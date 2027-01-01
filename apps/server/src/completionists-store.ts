import {
	type CompletionistsAnswer,
	type MercClears,
	type PlaylistEntry,
	rankCompletionists,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { type ClearRow, entryClears } from "./party-rules";
import { RUN_SESSIONS } from "./run-stats";

// The Completionists board (game-data completionists.ts): who cleared the
// most of the missions in rotation now. A clear is the one the party's Only
// uncompleted reads (party-rules.ts entryClears): a run completed on the
// mission's playlist in its current round, an Expedition from its first
// star. Read from the run rows in `renown_run_sessions` reported since the
// earliest round in rotation began. The route is routes/completionists.ts.

type StoredRow = ClearRow & { displayName?: unknown; steamId?: unknown };

/** What the board needs of a run row: every one in the rounds is read. */
const ROW_FIELDS = {
	_id: 0,
	completed: 1,
	displayName: 1,
	map: 1,
	missionId: 1,
	mode: 1,
	playlistId: 1,
	stars: 1,
	steamId: 1,
	syncedAt: 1,
} as const;

function timeOf(row: StoredRow): number | null {
	if (row.syncedAt instanceof Date) {
		return row.syncedAt.getTime();
	}
	if (typeof row.syncedAt === "string") {
		const at = Date.parse(row.syncedAt);
		return Number.isNaN(at) ? null : at;
	}
	return null;
}

/**
 * Each merc's clears of these entries, from their run rows: when they first
 * cleared each one in its round. Rows with no report time, of no merc or of
 * no entry in rotation are left out.
 */
export function foldMercClears(
	rows: readonly StoredRow[],
	entries: readonly PlaylistEntry[],
	starts: ReadonlyMap<string, number>
): MercClears[] {
	const dated = rows.flatMap((row) => {
		const at = timeOf(row);
		return at !== null && typeof row.steamId === "string"
			? [{ at, row, steamId: row.steamId }]
			: [];
	});
	dated.sort((a, b) => a.at - b.at);
	const mercs = new Map<
		string,
		{ clearedAt: Map<string, number>; displayName: string }
	>();
	for (const { at, row, steamId } of dated) {
		const { cleared } = entryClears([row], entries, starts);
		const merc = mercs.get(steamId) ?? {
			clearedAt: new Map<string, number>(),
			displayName: "",
		};
		// The latest name the merc's runs carry.
		if (typeof row.displayName === "string" && row.displayName) {
			merc.displayName = row.displayName;
		}
		for (const id of cleared) {
			if (!merc.clearedAt.has(id)) {
				merc.clearedAt.set(id, at);
			}
		}
		mercs.set(steamId, merc);
	}
	return [...mercs].map(([steamId, merc]) => ({ steamId, ...merc }));
}

/** The board for the entries in rotation now and their round starts. */
export async function readCompletionists(
	db: Db,
	entries: readonly PlaylistEntry[],
	starts: ReadonlyMap<string, number>,
	now: Date
): Promise<CompletionistsAnswer> {
	const answer = (mercs: readonly MercClears[]): CompletionistsAnswer => ({
		generatedAt: now.toISOString(),
		rows: rankCompletionists(mercs, entries.length),
		total: entries.length,
	});
	const roundStarts = entries.flatMap((entry) => {
		const start = starts.get(entry.id);
		return start === undefined ? [] : [start];
	});
	if (entries.length === 0) {
		return answer([]);
	}
	// An entry with no round start counts a clear of any time.
	const since = new Date(
		roundStarts.length === entries.length ? Math.min(...roundStarts) : 0
	);
	const rows = db.collection(RUN_SESSIONS);
	// A clear is a completed run, or an Expedition's first star.
	const [completed, starred] = await Promise.all(
		[{ completed: true }, { mode: "expedition", stars: { $gte: 1 } }].map(
			(filter) =>
				rows
					.find(
						{ ...filter, syncedAt: { $gte: since } },
						{ projection: ROW_FIELDS }
					)
					.toArray()
					.then((found) => found as StoredRow[])
		)
	);
	return answer(
		foldMercClears([...(completed ?? []), ...(starred ?? [])], entries, starts)
	);
}
