import type { Db } from "mongodb";

// Who played a run together. A Mission and a Gauntlet have one run id for the
// whole squad. In an Expedition, Raid, Escort, Civilian or Defend the Fort
// run the game server gives every merc a run of their own, named after the map
// and when they started (`pl_upward-s1798729733`, exp_rules.inc). Two of those
// were played together when they are on the same game server and map and were
// under way at the same time.

/** `<map>-s<Unix seconds of the start>`. */
export const PERSONAL_RUN_ID = /^(.+)-s(\d{10})$/;

/** Less time than this at the same moment is a changeover, not a run together. */
const SHARED_MS = 15_000;

/** Longer than anyone plays one personal run. */
const LONGEST_RUN_SECONDS = 86_400;

/**
 * Most rows read to find the squad in. Every merc who joins, or joins again,
 * while the run is under way has a row, and the order they come in says
 * nothing of who played along the longest.
 */
const NEAR_ROWS = 1000;

/** One merc's own run, from its start to the last report of it. */
export interface PersonalRun {
	endedAt: number;
	map: string;
	startedAt: number;
}

/** The merc's own run behind this id; null for an id the squad shares. */
export function personalRun(
	runId: unknown,
	endedAt: number
): PersonalRun | null {
	const parts = typeof runId === "string" ? PERSONAL_RUN_ID.exec(runId) : null;
	return parts?.[1] && parts[2]
		? { endedAt, map: parts[1], startedAt: Number(parts[2]) * 1000 }
		: null;
}

/** How long both runs were under way at once, 0 when not played together. */
export function sharedTime(one: PersonalRun, other: PersonalRun): number {
	const shared =
		Math.min(one.endedAt, other.endedAt) -
		Math.max(one.startedAt, other.startedAt);
	return one.map === other.map && shared >= SHARED_MS ? shared : 0;
}

/** The fields this needs of a row of `renown_run_sessions`. */
export interface TogetherRow {
	runId?: unknown;
	steamId?: unknown;
	syncedAt?: unknown;
}

const endOf = (row: TogetherRow) =>
	row.syncedAt instanceof Date ? row.syncedAt.getTime() : 0;

/**
 * The rows of the personal runs played together with this merc's, the one
 * that shared the most time first, at most `limit`. The merc's own row leads
 * when there is one.
 */
export async function readPersonalSquad<Row extends TogetherRow>(
	db: Db,
	collection: string,
	end: { runId: string; serverId: string; steamId: string },
	limit: number
): Promise<Row[]> {
	const { runId, serverId, steamId } = end;
	const rows = db.collection(collection);
	const own = (await rows.findOne({ runId, serverId, steamId })) as Row | null;
	// The run can end before its first report arrives.
	const mine = personalRun(runId, own ? endOf(own) : Date.now());
	if (!mine) {
		return own ? [own] : [];
	}
	const seconds = (ms: number) => Math.floor(ms / 1000);
	const idAt = (at: number) => `${mine.map}-s${at}`;
	// Ten digits each, so the ids sort by when the runs started.
	const near = (await rows
		.find({
			runId: {
				$gte: idAt(seconds(mine.startedAt) - LONGEST_RUN_SECONDS),
				$lte: idAt(seconds(mine.endedAt)),
			},
			serverId,
			syncedAt: { $gte: new Date(mine.startedAt + SHARED_MS) },
		})
		.limit(NEAR_ROWS)
		.toArray()) as unknown as Row[];
	const mates = near
		.flatMap((row) => {
			const theirs = personalRun(row.runId, endOf(row));
			const shared = theirs ? sharedTime(mine, theirs) : 0;
			return shared > 0 && row.steamId !== steamId ? [{ row, shared }] : [];
		})
		.sort((one, other) => other.shared - one.shared)
		.map(({ row }) => row);
	return (own ? [own, ...mates] : mates).slice(0, limit);
}
