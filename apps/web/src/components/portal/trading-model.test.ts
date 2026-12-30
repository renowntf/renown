import { beforeAll, describe, expect, test } from "bun:test";
import type { TradeOffer, TradePlayer } from "@renown/game-data";

import type * as TradingModel from "./trading-model";

let acceptOutcome: typeof TradingModel.acceptOutcome;
let afterFailedLook: typeof TradingModel.afterFailedLook;
let doneWith: typeof TradingModel.doneWith;
let openFromLink: typeof TradingModel.openFromLink;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ acceptOutcome, afterFailedLook, doneWith, openFromLink } = await import(
		"./trading-model"
	));
});

const NOW = Date.parse("2027-01-10T12:00:00Z");
const offer = {
	partner: { displayName: "Rusty Valve" },
	status: "open",
	theirItems: [{ count: 3, itemId: "scout-token" }],
	waitsUntil: null,
} as unknown as TradeOffer;

describe("what accepting an offer came to", () => {
	test("a swap that is made says what the merc got", () => {
		const answer = { ...offer, status: "accepted" } as TradeOffer;
		expect(acceptOutcome(offer, answer, NOW)).toEqual({
			traded: true,
			words: "Trade complete. You got 3 items from Rusty Valve.",
		});
		expect(acceptOutcome({ ...offer, theirItems: [] }, answer, NOW).words).toBe(
			"Trade complete. Rusty Valve got your gift."
		);
	});

	test("an offer that only began its wait is not a trade", () => {
		const answer = { ...offer, waitsUntil: "2027-01-11T12:00:00Z" };
		expect(acceptOutcome(offer, answer, NOW)).toEqual({
			traded: false,
			words:
				"Nothing has changed hands yet. This trade is large or one-sided: accept it again in a day.",
		});
		expect(acceptOutcome(offer, offer, NOW).traded).toBe(false);
	});
});

describe("a trade link that is answered", () => {
	const partner = { displayName: "Rusty Valve", id: "p2" } as TradePlayer;

	test("opens an offer to its owner", () => {
		expect(openFromLink(null, partner)).toEqual({
			counter: null,
			kind: "offer",
			partner,
		});
	});

	test("never replaces what is already open", () => {
		const other = { displayName: "Example Heavy", id: "p3" } as TradePlayer;
		const writing = openFromLink(null, other);
		expect(openFromLink(writing, partner)).toBe(writing);
		const live = { kind: "live", tradeId: "l1" } as const;
		expect(openFromLink(live, partner)).toBe(live);
	});
});

describe("the list of mercs that could not be read", () => {
	test("says why, and is not an empty list", () => {
		expect(
			afterFailedLook({ partners: null, problem: null }, "No answer", false)
		).toEqual({ partners: null, problem: "No answer" });
	});

	test("a failed refresh keeps the list without a word", () => {
		const look = { partners: [], problem: null };
		expect(afterFailedLook(look, "No answer", true)).toBe(look);
	});
});

test("the answer to one offer leaves the question of another open", () => {
	expect(doneWith("o1")("o1")).toBeNull();
	expect(doneWith("o1")("o2")).toBe("o2");
	expect(doneWith("o1")(null)).toBeNull();
});
