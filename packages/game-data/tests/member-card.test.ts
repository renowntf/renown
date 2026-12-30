import { describe, expect, test } from "bun:test";

import {
	type MemberCard,
	memberCardFinish,
	memberNumberText,
	memberPlaceText,
	memberSinceText,
	parseMemberCard,
} from "../src";

const CARD: MemberCard = {
	firstSignInAt: "2026-09-14T23:30:00.000Z",
	name: "Engie",
	number: 7,
	role: "Merc",
	steamId: "76561198000000001",
	total: 1234,
};

describe("the Renown ID card", () => {
	test("gold to 100, silver to 1000, steel after", () => {
		expect(
			[1, 100, 101, 1000, 1001, 25_000].map((number) =>
				memberCardFinish(number)
			)
		).toEqual(["gold", "gold", "silver", "silver", "steel", "steel"]);
	});

	test("the number has at least three digits", () => {
		expect([7, 42, 318, 12_345].map(memberNumberText)).toEqual([
			"#007",
			"#042",
			"#318",
			"#12345",
		]);
	});

	test("the caption says the place and the first day", () => {
		expect(memberPlaceText(CARD)).toBe("No. 7 of 1,234");
		// A total read a moment too early never says "No. 8 of 7".
		expect(memberPlaceText({ ...CARD, number: 8, total: 7 })).toBe(
			"No. 8 of 8"
		);
		expect(memberSinceText(CARD)).toContain("14 Sep");
		expect(memberSinceText(CARD)).toContain("2026");
	});

	test("an answer without a number is no card", () => {
		expect(parseMemberCard({ ...CARD, extra: 1 })).toEqual(CARD);
		for (const broken of [
			null,
			"card",
			{ ...CARD, number: null },
			{ ...CARD, number: 0 },
			{ ...CARD, total: "9" },
			{ ...CARD, firstSignInAt: "soon" },
			{ ...CARD, name: undefined },
		]) {
			expect(parseMemberCard(broken)).toBeNull();
		}
	});
});
