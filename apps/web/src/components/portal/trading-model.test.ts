import { beforeAll, describe, expect, test } from "bun:test";
import type { TradeOffer } from "@renown/game-data";

import type { acceptOutcome as acceptOutcomeType } from "./trading-model";

let acceptOutcome: typeof acceptOutcomeType;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ acceptOutcome } = await import("./trading-model"));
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
