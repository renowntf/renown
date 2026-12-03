import { describe, expect, test } from "bun:test";

import {
	formatHonorValue,
	HONOR_XP_BOOST_CAP,
	HONORS,
	honorXpBoost,
	WARLORDS,
	honorById,
	honorChatTag,
	honorsHeldBy,
	parseHonors,
} from "../src/index";

// Example data only: made-up mercs and numbers.
const ANSWER = {
	endsAt: "2026-12-01T00:00:00.000Z",
	holders: [
		{
			displayName: "Example Heavy",
			honorId: "scrap-king",
			image: null,
			steamId: "76561198000000011",
			value: 412,
		},
		{
			displayName: "Example Heavy",
			honorId: "giant-killer",
			image: null,
			steamId: "76561198000000011",
			value: 31,
		},
		{
			displayName: "Example Medic",
			honorId: "not-a-real-honor",
			image: null,
			steamId: "76561198000000012",
			value: 9,
		},
		{ honorId: "quickdraw", steamId: "76561198000000013", value: "fast" },
	],
	startsAt: "2026-11-30T00:00:00.000Z",
};

describe("honours", () => {
	test("every honour has a unique id and title", () => {
		expect(new Set(HONORS.map((honor) => honor.id)).size).toBe(HONORS.length);
		expect(new Set(HONORS.map((honor) => honor.title)).size).toBe(
			HONORS.length
		);
	});

	test("chat tags stay short enough for TF2 chat", () => {
		for (const honor of HONORS) {
			expect(honorChatTag(honor).length).toBeLessThanOrEqual(22);
		}
	});

	test("the parser keeps known honours and drops bad rows", () => {
		const parsed = parseHonors(ANSWER);
		expect(parsed?.holders.map((holder) => holder.honorId)).toEqual([
			"scrap-king",
			"giant-killer",
		]);
		expect(parseHonors({ holders: [] })).toBeNull();
		expect(parseHonors(null)).toBeNull();
	});

	test("a merc can hold more than one honour", () => {
		const held = honorsHeldBy(parseHonors(ANSWER), "76561198000000011");
		expect(held.map((honor) => honor.title)).toEqual([
			"Scrap King",
			"Giant Killer",
		]);
		expect(honorsHeldBy(null, "76561198000000011")).toEqual([]);
	});

	test("values read as people say them", () => {
		const scrap = honorById("scrap-king");
		const quick = honorById("quickdraw");
		const deep = honorById("last-mann-standing");
		if (!(scrap && quick && deep)) {
			throw new Error("missing honour");
		}
		expect(formatHonorValue(scrap, 1412)).toBe("1,412 robots destroyed");
		expect(formatHonorValue(quick, 1085)).toBe("Cleared in 18:05");
		expect(formatHonorValue(deep, 37)).toBe("Wave 37");
	});

	test("each region has one Warlord worth more XP than a daily honour", () => {
		expect(WARLORDS.map((honor) => honor.title)).toEqual([
			"Europe Warlord",
			"East Coast Warlord",
			"West Coast Warlord",
			"Asia Warlord",
		]);
		const daily = HONORS.filter((honor) => honor.region === null);
		for (const warlord of WARLORDS) {
			expect(warlord.xpBoost).toBeGreaterThan(daily[0]?.xpBoost ?? 0);
		}
	});

	test("held honours add up to a capped XP boost", () => {
		const parsed = parseHonors(ANSWER);
		expect(honorXpBoost(parsed, "76561198000000011")).toBe(10);
		expect(honorXpBoost(parsed, "76561198000000099")).toBe(0);
		const hoarder = parseHonors({
			...ANSWER,
			holders: HONORS.map((honor) => ({
				displayName: "Example Hoarder",
				honorId: honor.id,
				image: null,
				steamId: "76561198000000050",
				value: 1,
			})),
		});
		expect(honorXpBoost(hoarder, "76561198000000050")).toBe(HONOR_XP_BOOST_CAP);
	});
});
