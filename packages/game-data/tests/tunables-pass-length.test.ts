import { describe, expect, test } from "bun:test";

import {
	battlePassProgressWith,
	battlePassXpForLevelWith,
	DEFAULT_SEASON,
	effectiveTunables,
	MAX_PASS_LEVELS,
	passForSeason,
	type TunableOverrides,
	tunableChanges,
	tunableKeysSet,
	tunableSection,
	tunablesProblem,
	withoutRetiredTunables,
} from "../src/index";
import { defined, pluginSource } from "./plugin-source";

// The pass is as long as the season config's passLevels: the tunables set
// only the XP curve. A config saved while seasons.passLevels was a tunable
// still carries it. The plugin (season_pass.inc) only bounds the level it is
// told by the most a pass can have. Example data only.

/** A tunables document saved before seasons.passLevels was retired. */
const STORED = {
	dailyDuty: { punchXp: 250 },
	seasons: { passEarlyXp: 800, passLevels: 50 },
} as unknown as TunableOverrides;

describe("Tunables: the pass length is the season's", () => {
	test("a stored passLevels of 50 does not stop a pass of 100 at 50", () => {
		const values = effectiveTunables({ tunables: STORED });
		const levels = passForSeason({ ...DEFAULT_SEASON, passLevels: 100 }).levels;
		expect(levels).toBe(100);
		const top = battlePassXpForLevelWith(levels, levels, values);
		expect(battlePassProgressWith(top, levels, values)).toEqual({
			level: 100,
			xpForLevel: 0,
			xpIntoLevel: 0,
			xpToNext: 0,
		});
		const fiftyOne = battlePassXpForLevelWith(51, levels, values);
		expect(battlePassProgressWith(fiftyOne, levels, values).level).toBe(51);
	});

	test("a season of 60 levels caps at 60", () => {
		const values = effectiveTunables({ tunables: STORED });
		expect(battlePassProgressWith(10_000_000, 60, values).level).toBe(60);
		expect(battlePassXpForLevelWith(90, 60, values)).toBe(
			battlePassXpForLevelWith(60, 60, values)
		);
		const fiftyNine = battlePassXpForLevelWith(59, 60, values);
		expect(battlePassProgressWith(fiftyNine, 60, values)).toMatchObject({
			level: 59,
			xpToNext: battlePassXpForLevelWith(60, 60, values) - fiftyNine,
		});
	});

	test("the curve tunables still count", () => {
		const values = effectiveTunables({ tunables: STORED });
		expect(battlePassXpForLevelWith(2, 100, values)).toBe(800);
		expect(battlePassXpForLevelWith(2, 100)).toBe(750);
		expect(battlePassProgressWith(799, 100, values).level).toBe(1);
		expect(battlePassProgressWith(800, 100, values).level).toBe(2);
	});

	test("no tunable for the length, and the late curve may start after the last level", () => {
		const keys = tunableSection("seasons")?.fields.map((field) => field.key);
		expect(keys).toContain("passLateFrom");
		expect(keys).not.toContain("passLevels");
		expect(
			tunablesProblem({ seasons: { passLateFrom: MAX_PASS_LEVELS + 1 } })
		).toBeUndefined();
		expect(
			tunablesProblem({ seasons: { passLateFrom: MAX_PASS_LEVELS + 2 } })
		).toBe(
			`Tunable seasons.passLateFrom must be a whole number from 2 to ${MAX_PASS_LEVELS + 1}`
		);
	});

	test("the plugin says a level up to the most levels a pass can have", () => {
		const source = pluginSource("season_pass.inc");
		expect(Number(defined(source, "RENOWN_SEASON_PASS_MAX_LEVELS"))).toBe(
			MAX_PASS_LEVELS
		);
		expect(source).toContain("level > RENOWN_SEASON_PASS_MAX_LEVELS");
	});
});

describe("Tunables: a stored document with the retired seasons.passLevels", () => {
	test("is read and checked without it", () => {
		expect(tunablesProblem(STORED)).toBeUndefined();
		expect(tunableKeysSet(STORED)).toEqual([
			"dailyDuty.punchXp",
			"seasons.passEarlyXp",
		]);
		expect(effectiveTunables({ tunables: STORED }).seasons).not.toHaveProperty(
			"passLevels"
		);
		expect(tunableChanges(STORED, withoutRetiredTunables(STORED))).toEqual([]);
	});

	test("withoutRetiredTunables drops only the retired key and copies", () => {
		const clean = withoutRetiredTunables(STORED);
		expect(clean).toEqual({
			dailyDuty: { punchXp: 250 },
			seasons: { passEarlyXp: 800 },
		});
		expect(
			(STORED as unknown as { seasons: Record<string, unknown> }).seasons
				.passLevels
		).toBe(50);
		const plain = { dailyDuty: { punchXp: 250 } };
		expect(withoutRetiredTunables(plain)).toBe(plain);
		expect(withoutRetiredTunables("nope")).toBe("nope");
		// Other unknown keys are still refused.
		expect(tunablesProblem({ seasons: { passLength: 50 } })).toBe(
			"Unknown tunable seasons.passLength"
		);
	});
});
