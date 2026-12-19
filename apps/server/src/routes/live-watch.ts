import {
	isAotSide,
	type LiveMatch,
	type WatchListAnswer,
	type WatchListMatch,
	type WatchRecentMatch,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import type { Db, Document } from "mongodb";

import type { StoredServerHeartbeat } from "../domain";
import { type AppEnv, decode, orUnavailable, route } from "../http";
import { liveAvatars } from "../live-avatars";
import { shortIdSchema } from "../schema-fields";
import { SERVER_ACCESS } from "../server-access-store";
import { Database } from "../services/database";
import { TIMED_RUNS, TIMER_PBS } from "../timer-store";
import {
	LIVE_KEEP_MS,
	liveMatchFor,
	missionOf,
	type StoredLiveMatch,
} from "./live";
import { publicRadarOf } from "./live-radar";

// The public watch page (game-data live-watch.ts): the running matches on
// public servers, and one of them as the live board draws it, for anyone.
// A private server (server-access-store.ts) never shows. Nothing here holds
// a Steam ID, a join address or one merc's own contracts, XP or haul, and
// the radar streams in real time (live-radar.ts). A merc shows
// as in the game: by their name and their Steam picture.

const PUBLIC = { "Cache-Control": "public, max-age=2" } as const;

/** Finished matches the page offers when nothing runs. */
const RECENT_MAX = 6;
/** How far back a finished match still counts as recent. */
const RECENT_DAYS = 14;
/** Run rows read to find them: a run has a row per merc. */
const RECENT_ROWS = 400;

const MODES: readonly LiveMatch["mode"][] = ["rift", "expedition", "aot"];

function modeOf(value: unknown): LiveMatch["mode"] {
	return MODES.includes(value as LiveMatch["mode"])
		? (value as LiveMatch["mode"])
		: "rift";
}

/** The servers marked private now. */
async function privateServers(db: Db): Promise<Set<string>> {
	const rows = await db
		.collection<{ _id: string }>(SERVER_ACCESS)
		.find({ private: true })
		.toArray();
	return new Set(rows.map((row) => String(row._id)));
}

function mercsOf(stored: StoredLiveMatch): number {
	return stored.players.filter((player) => !player.bot).length;
}

/** The running public matches, the fullest first. */
export async function readWatchMatches(
	db: Db,
	now: number
): Promise<WatchListMatch[]> {
	const [rows, hidden] = await Promise.all([
		db
			.collection<StoredLiveMatch>("renown_live_matches")
			.find({ syncedAt: { $gte: new Date(now - LIVE_KEEP_MS) } })
			.toArray(),
		privateServers(db),
	]);
	return rows
		.filter((stored) => !hidden.has(stored._id) && mercsOf(stored) > 0)
		.map((stored): WatchListMatch => {
			const mission = missionOf(stored.missionId, stored.mode);
			return {
				aotSide: stored.aotSide ?? null,
				difficulty: mission.difficulty,
				mapId: stored.map,
				maxPlayers: Math.max(stored.maxPlayers, mercsOf(stored)),
				missionTitle: mission.name,
				mode: stored.mode,
				phase: stored.phase,
				playedSeconds: stored.playedSeconds ?? null,
				players: mercsOf(stored),
				playlistId: stored.playlistId ?? null,
				serverId: stored._id,
				serverLabel: stored.label,
				startedAt: stored.startedAt,
				updatedAt: stored.syncedAt.toISOString(),
				wave: Math.max(1, stored.wave),
				waves: stored.waves ?? null,
			};
		})
		.sort(
			(left, right) =>
				right.players - left.players ||
				Date.parse(left.startedAt) - Date.parse(right.startedAt)
		);
}

/** The last finished matches on public servers, newest first. */
export async function readWatchRecent(
	db: Db,
	now: number
): Promise<WatchRecentMatch[]> {
	const [rows, hidden] = await Promise.all([
		db
			.collection("renown_run_sessions")
			.find({
				syncedAt: { $gte: new Date(now - RECENT_DAYS * 86_400_000) },
			})
			.sort({ syncedAt: -1 })
			.limit(RECENT_ROWS)
			.toArray(),
		privateServers(db),
	]);
	const runs = new Map<
		string,
		{ first: Document; mercs: Set<string>; wave: number; won: boolean }
	>();
	for (const row of rows) {
		if (
			typeof row.runId !== "string" ||
			!row.runId ||
			typeof row.serverId !== "string" ||
			hidden.has(row.serverId)
		) {
			continue;
		}
		const id = `${row.serverId}:${row.runId}`;
		let run = runs.get(id);
		if (!run) {
			if (runs.size >= RECENT_MAX) {
				continue;
			}
			run = { first: row, mercs: new Set(), wave: 0, won: false };
			runs.set(id, run);
		}
		if (typeof row.steamId === "string") {
			run.mercs.add(row.steamId);
		}
		run.wave = Math.max(run.wave, typeof row.wave === "number" ? row.wave : 0);
		run.won ||= row.squadCompleted === true || row.completed === true;
	}
	// A run report page answers only for a timed run while the timed boards
	// have rows (game-data board-kinds.ts "timer", web lib/records-gate.ts).
	const ids = [...runs.keys()];
	const [timed, timerOpen] = await Promise.all([
		ids.length > 0
			? db
					.collection<{ _id: string }>(TIMED_RUNS)
					.find({ _id: { $in: ids } })
					.toArray()
			: Promise.resolve([]),
		db
			.collection(TIMER_PBS)
			.findOne({})
			.catch(() => null),
	]);
	const pages = new Set(timerOpen ? timed.map((run) => String(run._id)) : []);
	return [...runs].map(([id, run]): WatchRecentMatch => {
		const { syncedAt } = run.first;
		return {
			aotSide: isAotSide(run.first.aotSide) ? run.first.aotSide : null,
			completed: run.won,
			endedAt: (syncedAt instanceof Date
				? syncedAt
				: new Date(typeof syncedAt === "string" ? syncedAt : now)
			).toISOString(),
			id,
			mapId: typeof run.first.map === "string" ? run.first.map : "unknown",
			missionTitle:
				typeof run.first.missionId === "string"
					? missionOf(run.first.missionId, modeOf(run.first.mode)).name
					: "",
			mode: modeOf(run.first.mode),
			players: run.mercs.size,
			runPath: pages.has(id) ? `/records/run/${encodeURIComponent(id)}` : null,
			wave: run.wave,
		};
	});
}

export function registerLiveWatchRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/watch",
		route(
			Effect.fn("GET /api/renown/watch")(function* (c) {
				const database = yield* Database;
				const now = yield* Clock.currentTimeMillis;
				// Each half falls back to empty on its own: the page then shows
				// what it has, never an error.
				const [matches, recent] = yield* Effect.all([
					database
						.run((db) => readWatchMatches(db, now))
						.pipe(Effect.orElseSucceed((): WatchListMatch[] => [])),
					database
						.run((db) => readWatchRecent(db, now))
						.pipe(Effect.orElseSucceed((): WatchRecentMatch[] => [])),
				]);
				const answer: WatchListAnswer = { matches, recent };
				return c.json(answer, 200, PUBLIC);
			})
		)
	);

	app.get(
		"/api/renown/watch/:serverId",
		route(
			Effect.fn("GET /api/renown/watch/:serverId")(function* (c) {
				const database = yield* Database;
				const serverId = yield* decode(
					shortIdSchema,
					c.req.param("serverId"),
					400,
					"Invalid server"
				);
				const now = yield* Clock.currentTimeMillis;
				const match = yield* Effect.gen(function* () {
					const [stored, hidden] = yield* database.run((db) =>
						Promise.all([
							db.collection<StoredLiveMatch>("renown_live_matches").findOne({
								_id: serverId,
								syncedAt: { $gte: new Date(now - LIVE_KEEP_MS) },
							}),
							privateServers(db),
						])
					);
					if (!stored || hidden.has(serverId) || mercsOf(stored) === 0) {
						return null;
					}
					// Where the server runs, for the ping. A failed read leaves
					// it out.
					const where = yield* database
						.run((db) =>
							db
								.collection<StoredServerHeartbeat>("renown_server_heartbeats")
								.findOne(
									{ serverId },
									{ projection: { location: 1, pingUrl: 1 } }
								)
						)
						.pipe(Effect.orElseSucceed(() => null));
					const view: LiveMatch = {
						...liveMatchFor(
							stored,
							null,
							null,
							liveAvatars(stored.steamIds, now)
						),
						// The page is not a way onto the server.
						connectAddress: null,
						location: where?.location ?? null,
						pingUrl: where?.pingUrl ?? null,
						radar: publicRadarOf(serverId, stored.map, now),
					};
					return view;
				}).pipe(orUnavailable("Could not read the live match"));
				return c.json({ match }, 200, PUBLIC);
			})
		)
	);
}
