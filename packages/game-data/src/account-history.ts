// A merc's account history (#210): every change to their XP, Australium
// bars, items and tokens as one line, newest first. The merc reads their own
// on the site, staff read a merc's in the admin portal. The API builds the
// lines (apps/server account-history/), these are the shapes both sides
// share and the words of the filters.

import { isRecord, positiveWhole } from "./lib/numbers";

/** What a line changes. Trades (#202) move items and bars, so they are a
 *  source of these kinds, not a kind of their own. */
export const HISTORY_KINDS = ["xp", "bars", "items", "tokens"] as const;
export type HistoryKind = (typeof HISTORY_KINDS)[number];

/** Which way a line goes: into the account, or out of it. */
export const HISTORY_WAYS = ["gained", "spent"] as const;
export type HistoryWay = (typeof HISTORY_WAYS)[number];

export const HISTORY_KIND_LABELS: Readonly<Record<HistoryKind, string>> = {
	bars: "Bars",
	items: "Items",
	tokens: "Tokens",
	xp: "XP",
};

/** Lines on one page. */
export const HISTORY_PAGE = 40;

/** XP and token lines from the game servers go after this many days, because
 *  every match adds some. Bars, items and rewards stay. */
export const HISTORY_PLAY_DAYS = 365;

/** What the address picks: one kind, one way, or everything. */
export interface HistoryFilter {
	kind: HistoryKind | null;
	way: HistoryWay | null;
}

export interface HistoryLine {
	/** Signed: above 0 came in, below 0 went out. */
	amount: number;
	/** ISO time of the change. */
	at: string;
	id: string;
	kind: HistoryKind;
	/** What changed: "XP", "Australium bars", "Heavy Token", an item's name. */
	name: string;
	/** Why: "Played on Decoy", "Bought Mann Co. Cap". */
	reason: string;
	/** Where it came from: "Store", "Contracts", a game server's id. */
	source: string;
}

/** The answer of GET /api/renown/account/history and of
 *  GET /api/renown/admin/players/:steamId/history. */
export interface AccountHistory {
	lines: HistoryLine[];
	/** Asks for the page after this one; null on the last. */
	next: string | null;
	/** ISO time from which XP from play, tokens and earned items are listed;
	 *  null when nothing is recorded yet. */
	since: string | null;
	/** What the merc holds now; null when they cannot be read. */
	totals: { bars: number; items: number; xp: number } | null;
}

export function historyKind(value: unknown): HistoryKind | null {
	return HISTORY_KINDS.find((kind) => kind === value) ?? null;
}

export function historyWay(value: unknown): HistoryWay | null {
	return HISTORY_WAYS.find((way) => way === value) ?? null;
}

const text = (value: unknown): string | null =>
	typeof value === "string" && value !== "" ? value : null;

function time(value: unknown): string | null {
	const at = text(value);
	return at && Number.isFinite(Date.parse(at)) ? at : null;
}

function parseLine(value: unknown): HistoryLine | null {
	if (!isRecord(value)) {
		return null;
	}
	const id = text(value.id);
	const at = time(value.at);
	const kind = historyKind(value.kind);
	const name = text(value.name);
	const { amount } = value;
	if (
		!(id && at && kind && name) ||
		typeof amount !== "number" ||
		!Number.isFinite(amount)
	) {
		return null;
	}
	return {
		amount,
		at,
		id,
		kind,
		name,
		reason: text(value.reason) ?? "",
		source: text(value.source) ?? "",
	};
}

/** The history's answer, or null when it is not one. */
export function parseAccountHistory(value: unknown): AccountHistory | null {
	if (!(isRecord(value) && Array.isArray(value.lines))) {
		return null;
	}
	const { totals } = value;
	return {
		lines: value.lines.flatMap((entry) => parseLine(entry) ?? []),
		next: text(value.next),
		since: time(value.since),
		totals: isRecord(totals)
			? {
					bars: positiveWhole(totals.bars),
					items: positiveWhole(totals.items),
					xp: positiveWhole(totals.xp),
				}
			: null,
	};
}
