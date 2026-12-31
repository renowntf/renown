import { describe, expect, test } from "bun:test";

import { MAP_THEMES } from "@/components/map-themes";

import { CREAM, INK, RED } from "./og-parts";
import { contrast, countStat, readableOn } from "./og-words";

describe("the share card's tag", () => {
	test("keeps cream on the house red", () => {
		expect(readableOn(RED, CREAM, INK)).toBe(CREAM);
	});

	test("takes ink on a light colour and on a light gradient", () => {
		expect(readableOn("#ffcc4d", CREAM, INK)).toBe(INK);
		expect(
			readableOn("linear-gradient(180deg, #38f3ab, #1b8a60)", CREAM, INK)
		).toBe(INK);
	});

	test("can be read on every map's colour (big letters need 3 to 1)", () => {
		const faint = Object.entries(MAP_THEMES).filter(
			([, { accent }]) => contrast(readableOn(accent, CREAM, INK), accent) < 3
		);
		expect(faint).toEqual([]);
	});
});

test("a count of one has no plural", () => {
	expect(countStat(1, "Wave", "Waves")).toEqual({ label: "Wave", value: "1" });
	expect(countStat(7, "Wave", "Waves")).toEqual({ label: "Waves", value: "7" });
});
