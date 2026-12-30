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
import { isFresh } from "../lib/fresh";
import { liveAvatars } from "../live-avatars";
import { shortIdSchema } from "../schema-fields";
import { privateServers } from "../server-access-store";
import { asleepServers, isAsleep } from "../server-sleep";
import { Database } from "../services/database";
import { TIMED_RUNS, TIMER_PBS } from "../timer-store";
import {
	LIVE_KEEP_MS,
	liveMatchFor,
	missionOf,
	type StoredLiveMatch,
} from "./live";
import { publicRadarOf, watchListChanges } from "./live-radar";

// The public watch page (game-data live-watch.ts): the running matches on
// public servers, and one of them as the live board draws it, for anyone.
// A private server (server-access-store.ts) never shows, nor one that was put
// to sleep (server-sleep.ts). Nothing here holds a Steam ID, a join address or
// one merc's own contracts, XP or haul, and the radar streams in real time
// (live-radar.ts). A merc shows as in the game: by their name and their Steam
// picture.

const PUBLIC = { "Cache-Control": "public, max-age=2" } as const;

/** Finished matches the page offers when nothing runs. */
const RECENT_MAX = 6;
/** How far back a finished match still counts as recent. */
const RECENT_DAYS = 14;
/** Run rows read to find them: a run has a row per merc. */
const RECENT_ROWS = 400;
/** All the list needs of a run row, which also holds the merc's whole run. */
const RECENT_FIELDS = {
	aotSide: 1,
	completed: 1,
	map: 1,
	missionId: 1,
	mode: 1,
	private: 1,
	runId: 1,
	serverId: 1,
	squadCompleted: 1,
	steamId: 1,
	syncedAt: 1,
	wave: 1,
} as const;
/** Visitors who ask within this time share one read of the run rows. */
const RECENT_SHARE_MS = 3000;

const MODES: readonly LiveMatch["mode"][] = ["rift", "expedition", "aot"];

function modeOf(value: unknown): LiveMatch["mode"] {
	return MODES.includes(value as LiveMatch["mode"])
		? (value as LiveMatch["mode"])
		: "rift";
}

/** A run id: `<map>-<unix time>`, and `<map>-s<unix time>` for one merc's own
 * session of an Expedition. */
const RUN_ID = /^(.+)-(s?)(\d+)$/;

/** Whether a run row is of the match its server is playing now. */
function isStillLive(
	row: Document,
	live: Pick<StoredLiveMatch, "runId" | "startedAt"> | undefined
): boolean {
	if (!live) {
		return false;
	}
	if (!live.runId) {
		return (
			row.syncedAt instanceof Date &&
			row.syncedAt.getTime() >= Date.parse(live.startedAt)
		);
	}
	if (row.runId === live.runId) {
		return true;
	}
	// An Expedition's mercs report sessions that begin during its run.
	const session = RUN_ID.exec(String(row.runId));
	const run = RUN_ID.exec(live.runId);
	return (
		session?.[2] === "s" &&
		session[1] === run?.[1] &&
		Number(session[3]) >= Number(run?.[3])
	);
}

/** Sessions of one Expedition overlap by more than this. */
const SAME_MATCH_MS = 30_000;

/** When an Expedition merc's own session began, or null for any other run. */
function sessionStart(row: Document): number | null {
	const session = RUN_ID.exec(String(row.runId));
	return session?.[2] === "s" ? Number(session[3]) * 1000 : null;
}

function mercsOf(stored: StoredLiveMatch): number {
	return stored.players.filter((player) => !player.bot).length;
}

/** The running public matches, the fullest first. */
export async function readWatchMatches(
	db: Db,
	now: number
): Promise<WatchListMatch[]> {
	const [rows, hidden, asleep] = await Promise.all([
		db
			.collection<StoredLiveMatch>("renown_live_matches")
			.find({ syncedAt: { $gte: new Date(now - LIVE_KEEP_MS) } })
			.toArray(),
		privateServers(db),
		asleepServers(db),
	]);
	return rows
		.filter(
			(stored) =>
				!(hidden.has(stored._id) || asleep.has(stored._id)) &&
				mercsOf(stored) > 0
		)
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

/** The last read of the run rows, which later visitors join or reuse. */
let sharedRows: {
	at: number;
	changes: number;
	rows: Promise<Document[]>;
} | null = null;

/**
 * The newest run rows. Every open page asks at the same moment when the list
 * changes, so they share one read for a few seconds; a change of the list
 * starts a new one. Only the rows are shared, before anything is left out:
 * which servers are private and what still runs is read for each answer. A
 * read that fails is not kept.
 */
function recentRows(db: Db, now: number): Promise<Document[]> {
	const changes = watchListChanges();
	if (
		sharedRows?.changes === changes &&
		isFresh(sharedRows.at, now, RECENT_SHARE_MS)
	) {
		return sharedRows.rows;
	}
	const rows: Promise<Document[]> = db
		.collection("renown_run_sessions")
		.find(
			{ syncedAt: { $gte: new Date(now - RECENT_DAYS * 86_400_000) } },
			{ projection: { _id: 0, ...RECENT_FIELDS } }
		)
		.sort({ syncedAt: -1 })
		.limit(RECENT_ROWS)
		.toArray();
	const shared = { at: now, changes, rows };
	sharedRows = shared;
	rows.catch(() => {
		if (sharedRows === shared) {
			sharedRows = null;
		}
	});
	return rows;
}

/** The last finished matches on public servers, newest first. A match still
 * live on its server is not one of them. */
export async function readWatchRecent(
	db: Db,
	now: number
): Promise<WatchRecentMatch[]> {
	const [rows, hidden, running] = await Promise.all([
		recentRows(db, now),
		privateServers(db),
		db
			.collection<StoredLiveMatch>("renown_live_matches")
			.find(
				{ syncedAt: { $gte: new Date(now - LIVE_KEEP_MS) } },
				{ projection: { runId: 1, startedAt: 1 } }
			)
			.toArray(),
	]);
	const live = new Map(running.map((stored) => [stored._id, stored]));
	const runs = new Map<
		string,
		{
			/** An Expedition: the earliest start of its mercs' sessions. */
			began: number | null;
			first: Document;
			mercs: Set<string>;
			wave: number;
			won: boolean;
		}
	>();
	// The rows come newest first, so a session is of the match on its server
	// that began before the session ended.
	const matchOf = (row: Document, began: number | null) => {
		if (began === null || !(row.syncedAt instanceof Date)) {
			return;
		}
		const ended = row.syncedAt.getTime();
		return [...runs.values()].find(
			(run) =>
				run.began !== null &&
				run.first.serverId === row.serverId &&
				run.first.map === row.map &&
				run.began + SAME_MATCH_MS < ended
		);
	};
	for (const row of rows) {
		if (
			typeof row.runId !== "string" ||
			!row.runId ||
			typeof row.serverId !== "string" ||
			row.private === true ||
			hidden.has(row.serverId) ||
			isStillLive(row, live.get(row.serverId))
		) {
			continue;
		}
		const id = `${row.serverId}:${row.runId}`;
		const began = sessionStart(row);
		let run = runs.get(id) ?? matchOf(row, began);
		if (!run) {
			if (runs.size >= RECENT_MAX) {
				continue;
			}
			run = { began, first: row, mercs: new Set(), wave: 0, won: false };
			runs.set(id, run);
		}
		if (began !== null && run.began !== null) {
			run.began = Math.min(run.began, began);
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
					.find({ _id: { $in: ids } }, { projection: { _id: 1 } })
					.toArray()
			: Promise.resolve([]),
		db
			.collection(TIMER_PBS)
			.findOne({}, { projection: { _id: 1 } })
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
				const answer: WatchListAnswer = {
					matches,
					recent,
					serverTime: new Date(now).toISOString(),
				};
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
									{ projection: { asleepAt: 1, location: 1, pingUrl: 1 } }
								)
						)
						.pipe(Effect.orElseSucceed(() => null));
					if (where && isAsleep(where)) {
						return null;
					}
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
						serverTime: new Date(now).toISOString(),
					};
					return view;
				}).pipe(orUnavailable("Could not read the live match"));
				return c.json({ match }, 200, PUBLIC);
			})
		)
	);
}
