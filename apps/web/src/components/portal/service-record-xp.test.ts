import { describe, expect, test } from "bun:test";
import {
	CASUAL_LEVEL_COUNT,
	casualXpRequiredForLevel,
	DEFAULT_PROGRESSION,
	getCasualProgression,
} from "@renown/game-data";

import {
	hasPlayed,
	hasXp,
	seasonXpLine,
	seasonXpText,
} from "./service-record-xp";

// The XP a merc still needs for the next season level, on the board's record
// and the lobby's. The progression is built the way the API builds it
// (apps/server/src/domain.ts playerProgressionFromProgress), from season XP.

function progressAt(seasonXp: number) {
	const season = getCasualProgression(seasonXp);
	return {
		seasonLevel: season.level,
		seasonTier: season.tier,
		seasonXp,
		seasonXpForLevel: season.xpForLevel,
		seasonXpToNext: season.xpToNext,
	};
}

const LEVEL_2 = casualXpRequiredForLevel(2);
const LEVEL_3 = casualXpRequiredForLevel(3);

describe("XP to the next season level", () => {
	test("one XP short of level 2 needs exactly one more", () => {
		const line = seasonXpLine(progressAt(LEVEL_2 - 1));
		expect(line.nextLevel).toBe(2);
		expect(line.toNext).toBe(1);
		expect(line.into).toBe(LEVEL_2 - 1);
		expect(line.span).toBe(LEVEL_2);
	});

	test("exactly on level 2 starts the bar empty and counts to level 3", () => {
		const line = seasonXpLine(progressAt(LEVEL_2));
		expect(line.nextLevel).toBe(3);
		expect(line.into).toBe(0);
		expect(line.toNext).toBe(LEVEL_3 - LEVEL_2);
		expect(line.span).toBe(LEVEL_3 - LEVEL_2);
		expect(line.maxed).toBe(false);
	});

	test("a new merc needs the whole first level", () => {
		const line = seasonXpLine(DEFAULT_PROGRESSION);
		expect(line).toEqual({
			into: 0,
			maxed: false,
			nextLevel: 2,
			span: DEFAULT_PROGRESSION.seasonXpToNext,
			toNext: DEFAULT_PROGRESSION.seasonXpToNext,
		});
	});

	test("a second tier counts from its own start", () => {
		const tierXp = casualXpRequiredForLevel(CASUAL_LEVEL_COUNT);
		const line = seasonXpLine(progressAt(tierXp + LEVEL_2 + 10));
		expect(line.nextLevel).toBe(3);
		expect(line.into).toBe(10);
		expect(line.toNext).toBe(LEVEL_3 - LEVEL_2 - 10);
	});

	test("the top level of a tier has no next level to count to", () => {
		const top = casualXpRequiredForLevel(CASUAL_LEVEL_COUNT);
		const line = seasonXpLine(progressAt(top));
		expect(line.maxed).toBe(true);
		expect(line.toNext).toBe(0);
		expect(seasonXpText(line, String)).toBe("Top season level reached");
	});

	test("the bar's words say the XP and the level it leads to", () => {
		const line = seasonXpLine(progressAt(LEVEL_2 - 1));
		expect(seasonXpText(line, String)).toBe(
			`${LEVEL_2 - 1} of ${LEVEL_2} XP, 1 XP to level 2`
		);
	});
});

describe("what a merc has to show", () => {
	test("a new account has not played and has no XP", () => {
		expect(hasPlayed(DEFAULT_PROGRESSION)).toBe(false);
		expect(hasXp(DEFAULT_PROGRESSION)).toBe(false);
	});

	test("a mission, a wave or time in a run counts as played", () => {
		for (const stat of [
			"bestWave",
			"missionsCompleted",
			"timePlayedSeconds",
		] as const) {
			expect(hasPlayed({ ...DEFAULT_PROGRESSION, [stat]: 1 })).toBe(true);
		}
	});

	test("XP from the site is XP, not a game played", () => {
		const progress = { ...DEFAULT_PROGRESSION, careerXp: 5, seasonXp: 5 };
		expect(hasXp(progress)).toBe(true);
		expect(hasPlayed(progress)).toBe(false);
	});

	test("career XP alone is enough when a new season has just started", () => {
		expect(hasXp({ ...DEFAULT_PROGRESSION, careerXp: 5 })).toBe(true);
	});
});
