import {
	botCanteens,
	currentServerId,
	DEFAULT_RUNS,
	DEFAULT_STATS,
	isAotSide,
	parseRunScoreboard,
	runAfkOf,
	runCanteensOf,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import type { Document } from "mongodb";

import { playerStatsFromProgress, storedRunStats } from "../domain";
import {
	type AppEnv,
	decode,
	orUnavailable,
	refuse,
	requireSession,
	route,
} from "../http";
import { matchHeadCount } from "../match-heads";
import {
	matchSquad,
	readSquadRows,
	type SquadRow,
	squadSteamIds,
} from "../match-squad";
import { matchQuerySchema } from "../schemas";
import { privateServers } from "../server-access-store";
import { Database } from "../services/database";
import { steamAvatar } from "../steam-avatar";
import { readBoardSummaries, readSummaries } from "../steam-friends";
import { findLatestServerProgress, findSteamIdForUser } from "../store";
import { PRIVATE } from "./portal-headers";

/** A stored text field, or `fallback` when the row has none. */
function textOr(value: unknown, fallback: string): string {
	return typeof value === "string" ? value : fallback;
}

/** A stored count, or 0 when the row has none. */
function countOf(value: unknown): number {
	return typeof value === "number" ? value : 0;
}

/**
 * The stars of the waves the run played, and the wave they start at when that
 * is not wave 1. A row counts from wave 1, but Blitz starts at a late one: the
 * waves it skipped have no stars, and a cleared wave has at least one. A long
 * Expedition keeps only its last waves.
 */
function playedWaveStars(row: Document) {
	const stars: number[] = Array.isArray(row.waveStars) ? row.waveStars : [];
	const wave = countOf(row.wave);
	if (row.playlistId === "blitz" && stars.length > 0) {
		const first = stars.findIndex((count) => count > 0);
		const skipped = first < 0 ? stars.length - 1 : first;
		return {
			waveStars: stars.slice(skipped),
			...(skipped > 0 ? { waveStarsFrom: skipped + 1 } : {}),
		};
	}
	const from = wave - stars.length + 1;
	return {
		waveStars: stars,
		...(row.mode === "expedition" && stars.length > 0 && from > 1
			? { waveStarsFrom: from }
			: {}),
	};
}

/** The fields every view of one stored run row shares. */
function storedRunBasics(row: Document) {
	const afk = runAfkOf(row.afk);
	const canteens = runCanteensOf(row.canteens);
	return {
		...(afk ? { afk } : {}),
		...(isAotSide(row.aotSide) ? { aotSide: row.aotSide } : {}),
		// By kind; a run from before the kinds has only its scoreboard's totals.
		...(canteens ? { canteens } : {}),
		// A won Raid or Escort is a win of the merc too, though it cleared no
		// mission (#948).
		completed: row.completed === true || Boolean(row.objectiveWin),
		ducksEarned: countOf(row.ducksEarned),
		durationSeconds: countOf(row.durationSeconds),
		mapId: textOr(row.map, "unknown"),
		serverLabel: currentServerId(textOr(row.serverId, "Renown server")),
		stars: countOf(row.stars),
		wave: countOf(row.wave),
		...playedWaveStars(row),
	};
}

/** The recent runs on the site, and one merc's own match report. */
export function registerRunRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/runs",
		route(
			Effect.fn("GET /api/renown/runs")(function* (c) {
				const database = yield* Database;
				const rows = yield* database
					.run(async (db) => {
						const hidden = await privateServers(db);
						// A row keeps the flag its server had when it was synced.
						return await db
							.collection("renown_run_sessions")
							.find({
								private: { $ne: true },
								serverId: { $nin: [...hidden] },
							})
							.sort({ syncedAt: -1 })
							.limit(50)
							.toArray();
					})
					// An empty response is truthful while the match collection is
					// unavailable.
					.pipe(Effect.orElseSucceed(() => []));
				const sessions = rows.map((row) => ({
					...storedRunBasics(row),
					displayName: textOr(
						row.displayName,
						`Steam ${typeof row.steamId === "string" ? row.steamId.slice(-6) : "player"}`
					),
					id:
						typeof row.runId === "string"
							? `${row.runId}-${row.steamId}`
							: String(row._id),
					mission: textOr(row.missionId, "run"),
					mode: row.mode,
					scoreboard: parseRunScoreboard(row.scoreboard),
					stats: storedRunStats(row.stats),
				}));
				return c.json({
					sessions: sessions.length > 0 ? sessions : DEFAULT_RUNS,
				});
			})
		)
	);

	app.get(
		"/api/renown/match",
		route(
			Effect.fn("GET /api/renown/match")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c);
				const query = yield* decode(
					matchQuerySchema,
					{ runId: c.req.query("runId") },
					400,
					"Invalid match"
				);
				const steamId = yield* findSteamIdForUser(session.user.id);
				if (!steamId) {
					return yield* refuse(409, "Steam account required");
				}
				return yield* Effect.gen(function* () {
					const rows = yield* database.run((db) =>
						db
							.collection("renown_run_sessions")
							.find({ runId: query.runId, steamId })
							.sort({ syncedAt: -1 })
							.limit(1)
							.toArray()
					);
					const row = rows[0];
					if (!row) {
						return yield* refuse(404, "Match record not found");
					}
					const latest = yield* findLatestServerProgress(steamId);
					const stats =
						storedRunStats(row.stats) ??
						(latest ? playerStatsFromProgress(latest) : DEFAULT_STATS);
					const mode = ["rift", "expedition", "aot"].includes(row.mode)
						? (row.mode as "rift" | "expedition" | "aot")
						: "rift";
					// Everyone who played this run, for the end screen's lineup.
					// A read that fails costs the lineup, never the report.
					const mates = yield* database
						.run((db) => readSquadRows(db, query.runId, row.serverId, steamId))
						.pipe(Effect.orElseSucceed((): SquadRow[] => []));
					const nowMs = yield* Clock.currentTimeMillis;
					// A known name does not wait for Steam. The names of a private
					// run are on no public page, so they are not kept.
					const readNames =
						row.private === true ? readSummaries : readBoardSummaries;
					const summaries = yield* Effect.promise(() =>
						readNames(squadSteamIds(mates), nowMs)
					);
					const squad = matchSquad(
						mates,
						{
							avatarUrl: steamAvatar(session.user.image),
							displayName: (session.user.name ?? "").trim().slice(0, 64),
							steamId,
						},
						summaries
					);
					const bots = botCanteens(
						[row, ...mates].map((entry) => entry.canteens)
					);
					return c.json(
						{
							// The bots' canteens, never in a merc's own numbers.
							...(bots ? { botCanteens: bots } : {}),
							// The robot heads each merc banked from this run, or null
							// when nobody did (match-heads.ts). Not a `debrief`: the
							// API keeps no XP or loot to fill one.
							headCount: matchHeadCount(squad, [row, ...mates]),
							run: {
								...storedRunBasics(row),
								displayName: textOr(row.displayName, session.user.name),
								id: `${query.runId}-${steamId}`,
								mission: textOr(row.missionId, "Operation"),
								mode,
								// The merc's TF2 MvM scoreboard of this run, for
								// the report; absent on runs from before it.
								scoreboard: parseRunScoreboard(row.scoreboard),
								// The squad's result: a merc who joined late is told
								// the mission was cleared, and that it is not theirs.
								squadCompleted:
									row.squadCompleted === true || row.completed === true,
								stats,
							},
							squad,
							stats,
						},
						200,
						PRIVATE
					);
				}).pipe(orUnavailable("Could not read match record"));
			})
		)
	);
}
