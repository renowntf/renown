import { describe, expect, test } from "bun:test";
import type { LiveTrade, TradeBoard, TradeOffer } from "@renown/game-data";

import {
	keepBoard,
	NO_BOARD,
	offersTaken,
	otherSideMoved,
	shownBoard,
	tryUntilDone,
	waitingTrades,
} from "./trade-state";

// Example data only: made-up mercs, offers and trades.

function offer(fields: Partial<TradeOffer>): TradeOffer {
	return { id: "o1", incoming: false, status: "open", ...fields } as TradeOffer;
}

function board(playerId: string, offers: readonly TradeOffer[] = []) {
	return { invites: [], offers, playerId } as unknown as TradeBoard;
}

describe("the board that is kept", () => {
	const mine = board("example-steam-1");
	const kept = keepBoard(NO_BOARD, "merc-1", { board: mine, kind: "board" });

	test("stays on screen while the network is away", () => {
		expect(shownBoard(kept, "merc-1")).toEqual({
			board: mine,
			status: "ready",
		});
		const after = keepBoard(kept, "merc-1", { kind: "failed" });
		expect(shownBoard(after, "merc-1")).toEqual({
			board: mine,
			status: "ready",
		});
	});

	test("is never shown to the next merc in the same browser", () => {
		const none = { board: null, status: "loading" } as const;
		expect(shownBoard(kept, "merc-2")).toEqual(none);
		expect(shownBoard(kept, null)).toEqual(none);
		expect(shownBoard(NO_BOARD, null)).toEqual(none);
		// Their first request failing does not bring it back either.
		const after = keepBoard(kept, "merc-2", { kind: "failed" });
		expect(shownBoard(after, "merc-2")).toEqual({
			board: null,
			status: "error",
		});
		expect(after.board).toBeNull();
	});

	test("goes once trading is switched off", () => {
		const after = keepBoard(kept, "merc-1", { kind: "closed" });
		expect(shownBoard(after, "merc-1")).toEqual({
			board: null,
			status: "closed",
		});
	});
});

test("only open offers to you and invites wait", () => {
	expect(waitingTrades(null)).toBe(0);
	const full = {
		...board("me", [
			offer({ id: "o1", incoming: true }),
			offer({ id: "o2" }),
			offer({ id: "o3", incoming: true, status: "declined" }),
		]),
		invites: [{ id: "l1" }],
	} as unknown as TradeBoard;
	expect(waitingTrades(full)).toBe(2);
});

describe("a sent offer the other merc accepted", () => {
	const ids = (before: TradeBoard | null, next: TradeBoard) =>
		offersTaken(before, next).map(({ id }) => id);
	const open = board("me", [offer({})]);
	const taken = board("me", [offer({ status: "accepted" })]);

	test("is told once", () => {
		expect(ids(open, taken)).toEqual(["o1"]);
		expect(ids(taken, taken)).toEqual([]);
	});

	test("is not told from the first board, nor from another merc's", () => {
		expect(ids(null, taken)).toEqual([]);
		expect(ids(board("somebody"), taken)).toEqual([]);
	});

	test("is not one that came to you, nor one that was declined", () => {
		const next = board("me", [
			offer({ incoming: true, status: "accepted" }),
			offer({ id: "o2", status: "declined" }),
		]);
		expect(ids(open, next)).toEqual([]);
	});
});

test("what the counter refused is old once the other side moves", () => {
	const side = { confirmed: false, items: [], present: true, ready: false };
	const trade = {
		chat: [],
		rev: 1,
		status: "open",
		them: side,
		you: side,
	} as unknown as LiveTrade;
	expect(otherSideMoved(null, trade)).toBe(false);
	expect(otherSideMoved(trade, { ...trade, rev: 2 })).toBe(false);
	expect(
		otherSideMoved(trade, { ...trade, you: { ...side, ready: true } })
	).toBe(false);
	for (const them of [
		{ ...side, items: [{ count: 1, itemId: "bars" }] },
		{ ...side, present: false },
		{ ...side, ready: true },
	]) {
		expect(otherSideMoved(trade, { ...trade, them })).toBe(true);
	}
});

describe("trying again", () => {
	/** Fails until the `good`th try, and answers how many there were. */
	async function run(good: number, tries: number, stopAt = 0) {
		let made = 0;
		await new Promise<void>((resolve) => {
			const stop = tryUntilDone(
				() => {
					made += 1;
					if (made === stopAt) {
						stop();
					}
					if (made === good || made === tries || made === stopAt) {
						setTimeout(resolve, 20);
					}
					return Promise.resolve(made === good);
				},
				1,
				tries
			);
		});
		return made;
	}

	test("a join that failed is sent until it goes through", async () => {
		expect(await run(3, 10)).toBe(3);
	});

	test("it ends when it is stopped, and after the last try", async () => {
		expect(await run(9, 10, 2)).toBe(2);
		expect(await run(99, 4)).toBe(4);
	});
});
