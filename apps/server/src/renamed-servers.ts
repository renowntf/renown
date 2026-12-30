import {
	COMMUNITY_STAT_KEYS,
	currentServerId,
	formerServerIds,
	RENAMED_SERVER_IDS,
	safeCount,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { isRecord } from "./lib/stored-values";
import { Database } from "./services/database";
import {
	STAT_COMMUNITY,
	STAT_MARKS,
	STAT_TOTALS,
	type StoredStatMark,
	type StoredStatSums,
} from "./stat-totals-store";

// A renamed game server (#222) kept its own counts of every merc: what it
// reports under its new id holds all it reported under the old one. So what
// is stored under both ids is one server's count, not two, and adding both
// counts the merc's play from before the rename twice.

/**
 * What a merc's servers hold, without what a renamed server left under its
 * old id once the same server has reported under the new one. A merc who has
 * not played there since keeps the old one.
 */
export function withoutRenamed<T>(
	held: readonly T[],
	idOf: (entry: T) => string | undefined
): T[] {
	const ids = new Set(held.map(idOf));
	return held.filter((entry) => {
		const id = idOf(entry);
		if (id === undefined) {
			return true;
		}
		const now = currentServerId(id);
		return now === id || !ids.has(now);
	});
}

/** Every id one game server has reported under. */
export function idsOfServer(serverId: string): string[] {
	return [serverId, ...formerServerIds(serverId)];
}

/**
 * The stats a renamed server last reported of a merc under its old id: what
 * its first report under the new one is measured from. Null for a server that
 * kept its id, and for a merc it never reported before.
 */
export async function formerStats(
	db: Db,
	{ serverId, steamId }: { serverId: string; steamId: string }
): Promise<Record<string, unknown> | null> {
	const former = formerServerIds(serverId);
	const row =
		former.length > 0
			? await db
					.collection("renown_server_progress")
					.findOne({ serverId: { $in: former }, steamId })
			: null;
	return isRecord(row?.stats) ? row.stats : null;
}

/** Most marks one look at a renamed server reads. */
const FOLD_MAX = 20_000;

/** The one season a merc's sums hold, null with none or several. */
function onlySeason(sums: unknown): string | null {
	const seasons = isRecord(sums) ? sums.seasons : undefined;
	const numbers = isRecord(seasons) ? Object.keys(seasons) : [];
	return numbers.length === 1 ? (numbers[0] ?? null) : null;
}

/** The counts to take off again, by path, never more than is there. */
function takeOff(
	sums: Record<string, unknown>,
	counted: Record<string, unknown>
): Record<string, number> {
	const season = onlySeason(sums);
	const seasons = isRecord(sums.seasons) ? sums.seasons : {};
	const off: Record<string, number> = {};
	for (const [path, held] of [
		["career", sums.career],
		...(season === null ? [] : [[`seasons.${season}`, seasons[season]]]),
	] as [string, unknown][]) {
		for (const key of COMMUNITY_STAT_KEYS) {
			const there = isRecord(held) ? safeCount(held[key]) : 0;
			const amount = Math.min(there, safeCount(counted[key]));
			if (amount > 0) {
				off[`${path}.${key}`] = -amount;
			}
		}
	}
	return off;
}

/** The new id's counts hold all of the old one's: the server carried on. */
function carriedOn(
	before: Record<string, unknown>,
	after: Record<string, unknown>
): boolean {
	return COMMUNITY_STAT_KEYS.every(
		(key) => safeCount(after[key]) >= safeCount(before[key])
	);
}

/**
 * Takes the counts of a renamed server's old id off the stat totals again,
 * for each merc whose first report under the new id added all of them a
 * second time. The new mark names the old one in `carriedFrom`, written
 * before the totals: a merc is put right once, also with two API processes at
 * once, and one whose first new report already went on from the old mark
 * (stat-totals-store.ts) is left alone. Answers how many mercs changed.
 */
export async function foldRenamedStats(db: Db): Promise<number> {
	const marks = db.collection<StoredStatMark>(STAT_MARKS);
	const totals = db.collection<StoredStatSums>(STAT_TOTALS);
	let changed = 0;
	for (const [from, to] of RENAMED_SERVER_IDS) {
		const old = await marks
			.find({ _id: { $gte: `${from}:`, $lt: `${from};` } })
			.limit(FOLD_MAX)
			.toArray();
		for (const mark of old) {
			const steamId = mark._id.slice(from.length + 1);
			const _id = `${to}:${steamId}`;
			const after = await marks.findOne({ _id });
			if (!(after && carriedOn(mark.stats, after.stats))) {
				continue;
			}
			const claim = await marks.updateOne(
				{ _id, carriedFrom: { $exists: false } },
				{ $set: { carriedFrom: mark._id } }
			);
			if (claim.matchedCount !== 1) {
				continue;
			}
			const sums = await totals.findOne({ _id: steamId });
			const off = sums ? takeOff({ ...sums }, mark.stats) : {};
			if (Object.keys(off).length === 0) {
				continue;
			}
			await totals.updateOne({ _id: steamId }, { $inc: off });
			await db
				.collection<StoredStatSums>(STAT_COMMUNITY)
				.updateOne({ _id: "all" }, { $inc: off });
			changed += 1;
		}
	}
	return changed;
}

/** `foldRenamedStats` once at start (index.ts); a failure waits for the next. */
export const foldRenamedStatsAtStart = Effect.gen(function* () {
	const database = yield* Database;
	const changed = yield* database.run(foldRenamedStats);
	if (changed > 0) {
		yield* Effect.logInfo(
			`Stat totals: ${changed} mercs no longer count a renamed server twice`
		);
	}
}).pipe(
	Effect.catchCause((cause) =>
		Effect.logWarning("The stat totals of renamed servers failed", cause)
	)
);

/** Once more when the API this one replaces is gone: it may still have added
 * a returning merc's old counts again after the first look. */
export const foldRenamedStatsLater = Effect.sleep("15 minutes").pipe(
	Effect.andThen(foldRenamedStatsAtStart)
);
