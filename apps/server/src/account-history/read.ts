import {
	type AccountHistory,
	HISTORY_PAGE,
	type HistoryFilter,
	type HistoryLine,
} from "@renown/game-data";
import type { Db, Filter } from "mongodb";

import { readWallet } from "../bar-store";
import { whole } from "../lib/stored-values";
import { latestServerProgress } from "../progress-reads";
import { ledgerStart } from "./ledger";
import { HISTORY_SOURCES, type HistorySource, type SourceDoc } from "./sources";

// One page of a merc's account history (#210), newest first, from all the
// records at once.
//
// The page is a place in time, not a page number: the cursor is the last
// record shown, so a line that lands while a merc pages moves nothing. Each
// source is asked for one page and one more past the cursor, and the newest
// of them all make the page. Records of the same moment go by source, then
// by id, so none is skipped or shown twice.

/** The last record of a page: its time, its source and its id. */
interface Cursor {
	at: Date;
	id: string;
	source: number;
}

interface Found {
	at: Date;
	doc: SourceDoc;
	source: number;
}

const CURSOR = /^(\d{1,15})\.(\d{1,3})\.(.{1,300})$/;
const EPOCH = new Date(0);

const cursorText = ({ at, id, source }: Cursor): string =>
	`${at.getTime()}.${source}.${id}`;

/** The cursor of an address, or null when it is not one. */
export function historyCursor(text: string): Cursor | null {
	const [, at, source, id] = CURSOR.exec(text) ?? [];
	return at && source && id
		? { at: new Date(Number(at)), id, source: Number(source) }
		: null;
}

/** Whether a source can hold a line the address asks for. */
function asked(source: HistorySource, { kind, way }: HistoryFilter): boolean {
	return (
		(kind === null || source.kinds.includes(kind)) &&
		!(source.gains && way === "spent")
	);
}

/** A source's next records after the cursor, one more than a page. */
async function readSource(
	db: Db,
	steamId: string,
	filter: HistoryFilter,
	index: number,
	cursor: Cursor | null
): Promise<Found[]> {
	const source = HISTORY_SOURCES[index];
	if (!(source && asked(source, filter))) {
		return [];
	}
	const { collection, date } = source;
	const read = (where: Record<string, unknown>) =>
		db
			.collection<SourceDoc>(collection)
			.find({
				...source.where(filter),
				...where,
				steamId,
			} as Filter<SourceDoc>)
			.sort({ [date]: -1, _id: -1 })
			.limit(HISTORY_PAGE + 1)
			.toArray();
	const older = read({
		[date]: cursor ? { $gt: EPOCH, $lt: cursor.at } : { $gt: EPOCH },
	});
	// The rest of the cursor's own moment.
	const same =
		cursor && index >= cursor.source
			? read({
					[date]: { $gte: cursor.at, $lte: cursor.at },
					...(index === cursor.source ? { _id: { $lt: cursor.id } } : {}),
				})
			: [];
	return [...(await same), ...(await older)].flatMap((doc) => {
		const at = doc[date];
		return at instanceof Date ? [{ at, doc, source: index }] : [];
	});
}

/** The lines of a page and the cursor of the next, null on the last. */
export async function readHistoryLines(
	db: Db,
	steamId: string,
	filter: HistoryFilter,
	cursor: Cursor | null,
	titles: ReadonlyMap<string, string>
): Promise<{ lines: HistoryLine[]; next: string | null }> {
	const found = (
		await Promise.all(
			HISTORY_SOURCES.map((_, index) =>
				readSource(db, steamId, filter, index, cursor)
			)
		)
	).flat();
	// The sort keeps the order inside a source: its newest came first.
	found.sort((a, b) => b.at.getTime() - a.at.getTime() || a.source - b.source);
	const lines: HistoryLine[] = [];
	let taken = 0;
	for (const { at, doc, source } of found.slice(0, HISTORY_PAGE)) {
		if (lines.length >= HISTORY_PAGE) {
			break;
		}
		taken += 1;
		const made =
			HISTORY_SOURCES[source]?.lines(doc, titles, filter.way) ?? [];
		for (const [index, line] of made.entries()) {
			lines.push({
				...line,
				at: at.toISOString(),
				id: `${source}.${doc._id}.${index}`,
			});
		}
	}
	const last = found[taken - 1];
	return {
		lines,
		next:
			last && found.length > taken
				? cursorText({ at: last.at, id: last.doc._id, source: last.source })
				: null,
	};
}

/** A page with what the merc holds now and the day the ledger started. */
export async function readAccountHistory(
	db: Db,
	steamId: string,
	filter: HistoryFilter,
	cursor: Cursor | null,
	titles: ReadonlyMap<string, string>
): Promise<AccountHistory> {
	const [page, wallet, progress, since] = await Promise.all([
		readHistoryLines(db, steamId, filter, cursor, titles),
		readWallet(db, steamId),
		latestServerProgress(db, steamId),
		ledgerStart(db),
	]);
	return {
		...page,
		since: since?.toISOString() ?? null,
		totals: {
			bars: whole(wallet?.bars),
			items: wallet?.owned?.length ?? 0,
			xp: whole(progress?.xp?.career),
		},
	};
}
