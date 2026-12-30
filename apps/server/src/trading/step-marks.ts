import type { Db } from "mongodb";

import { type StoredTrade, tradesOf } from "./trade-model";

// The marks a swap leaves in a wallet or a backpack (swap-steps.ts):
//
//   `<trade>:out`       what the merc gives is taken
//   `<trade>:was:<id>`  that item had come by a trade before it was taken
//   `<trade>:in`        what the merc gets is there
//   `<trade>:back`      what was taken is back, or will never be taken
//
// The id of a trade has no colon in it.

/** Marks a document keeps. Only trades that are over make room. */
const STEPS_KEEP = 1000;
const WAS = ":was:";

const tradeOf = (mark: string) => mark.split(":", 1)[0] ?? mark;

/** The marks with these added. Past the most, the oldest finished trades go,
 * each with all its marks; one that still runs here is never forgotten. */
export function withStep(
	steps: readonly string[] | undefined,
	...marks: string[]
): string[] {
	const all = [...(steps ?? []), ...marks];
	let over = all.length - STEPS_KEEP;
	if (over <= 0) {
		return all;
	}
	const gone = new Set<string>();
	for (const mark of all) {
		const trade = tradeOf(mark);
		if (over <= 0) {
			break;
		}
		if (!gone.has(trade) && (mark.endsWith(":in") || mark.endsWith(":back"))) {
			gone.add(trade);
			over -= all.filter((other) => tradeOf(other) === trade).length;
		}
	}
	return all.filter((mark) => !gone.has(tradeOf(mark)));
}

/** The marks of the items that came by a trade before this one took them. */
export function wasReceived(
	trade: Pick<StoredTrade, "_id">,
	items: readonly string[],
	received: readonly string[] | undefined
): string[] {
	const kept = new Set(received ?? []);
	return items
		.filter((id) => kept.has(id))
		.map((id) => `${trade._id}${WAS}${id}`);
}

/** The items `wasReceived` marked. */
export function receivedBefore(
	trade: Pick<StoredTrade, "_id">,
	steps: readonly string[]
): string[] {
	const start = `${trade._id}${WAS}`;
	return steps.flatMap((mark) =>
		mark.startsWith(start) ? [mark.slice(start.length)] : []
	);
}

/**
 * Whether a trade still takes. Asked after the document was read and before
 * it is written: a trade that moved on in between has changed the document,
 * so the write of a request that slept meanwhile does not go through.
 */
export async function stillTakes(
	db: Db,
	trade: Pick<StoredTrade, "_id">
): Promise<boolean> {
	const now = await tradesOf(db).findOne({ _id: trade._id });
	return now?.phase === "take";
}
