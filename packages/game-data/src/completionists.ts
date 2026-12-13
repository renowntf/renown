// The Completionists board on Records: the mercs who cleared the most of the
// missions in rotation now, every playlist's current round (rotations.mdx,
// "Rotation rounds and clears"). A clear is what the party's Only
// uncompleted reads (the API's entryClears): a mission completed on its
// playlist in its current round, an Expedition from its first star. Those
// who cleared every one come first; a tie goes to the merc whose last clear
// came first. The API ranks (GET COMPLETIONISTS_PATH) and the site reads the
// answer with parseCompletionists.

/** Where the API answers the board. Public and the same for everyone. */
export const COMPLETIONISTS_PATH = "/api/renown/stats/completionists";

/** Places the board lists. */
export const COMPLETIONISTS_LIMIT = 25;

export interface CompletionistRow {
	rank: number;
	steamId: string;
	displayName: string;
	/** Missions in rotation now that the merc cleared in their round. */
	cleared: number;
	/** True when the merc cleared every mission in rotation. */
	full: boolean;
	/** ISO time of the clear that brought the merc to their count. */
	lastClearAt: string;
}

export interface CompletionistsAnswer {
	generatedAt: string;
	/** Missions in rotation now, every playlist's current round. */
	total: number;
	rows: readonly CompletionistRow[];
}

/** One merc's clears: each mission's id and when they first cleared it in
 *  its round, in milliseconds. */
export interface MercClears {
	steamId: string;
	displayName: string;
	clearedAt: ReadonlyMap<string, number>;
}

function lastClear(merc: MercClears): number {
	let last = 0;
	for (const at of merc.clearedAt.values()) {
		last = Math.max(last, at);
	}
	return last;
}

/**
 * The board: every merc with a clear, the most cleared first, then the one
 * whose last clear came first, then by Steam id so the order holds. At most
 * `limit` places.
 */
export function rankCompletionists(
	mercs: readonly MercClears[],
	total: number,
	limit: number = COMPLETIONISTS_LIMIT
): CompletionistRow[] {
	return mercs
		.filter((merc) => merc.clearedAt.size > 0)
		.map((merc) => ({
			cleared: Math.min(total, merc.clearedAt.size),
			last: lastClear(merc),
			merc,
		}))
		.sort(
			(a, b) =>
				b.cleared - a.cleared ||
				a.last - b.last ||
				a.merc.steamId.localeCompare(b.merc.steamId)
		)
		.slice(0, Math.max(0, limit))
		.map(({ cleared, last, merc }, index) => ({
			cleared,
			displayName: merc.displayName || `Merc ${merc.steamId.slice(-4)}`,
			full: total > 0 && cleared >= total,
			lastClearAt: new Date(last).toISOString(),
			rank: index + 1,
			steamId: merc.steamId,
		}));
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function count(value: unknown): number | null {
	return typeof value === "number" && Number.isInteger(value) && value >= 0
		? value
		: null;
}

function parseRow(raw: unknown, total: number): CompletionistRow[] {
	if (!isRecord(raw)) {
		return [];
	}
	const cleared = count(raw.cleared);
	const rank = count(raw.rank);
	if (
		cleared === null ||
		cleared === 0 ||
		rank === null ||
		typeof raw.steamId !== "string" ||
		typeof raw.lastClearAt !== "string" ||
		Number.isNaN(Date.parse(raw.lastClearAt))
	) {
		return [];
	}
	return [
		{
			cleared: Math.min(cleared, total),
			displayName:
				typeof raw.displayName === "string" && raw.displayName
					? raw.displayName
					: `Merc ${raw.steamId.slice(-4)}`,
			full: raw.full === true && cleared >= total,
			lastClearAt: raw.lastClearAt,
			rank,
			steamId: raw.steamId,
		},
	];
}

/** The API's answer, or null when it is not one. A row that is not one is
 *  left out. */
export function parseCompletionists(
	value: unknown
): CompletionistsAnswer | null {
	if (!isRecord(value)) {
		return null;
	}
	const total = count(value.total);
	if (
		total === null ||
		typeof value.generatedAt !== "string" ||
		!Array.isArray(value.rows)
	) {
		return null;
	}
	return {
		generatedAt: value.generatedAt,
		rows: total > 0 ? value.rows.flatMap((raw) => parseRow(raw, total)) : [],
		total,
	};
}
