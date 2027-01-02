import { describe, expect, test } from "bun:test";

import {
	botCanteens,
	CANTEEN_KINDS,
	CANTEEN_LABELS,
	CANTEEN_MAX_WAVES,
	canteensByCount,
	canteenTally,
	mostUsedCanteen,
	parseCanteenTally,
	parseMatchSquad,
	parsePlayerStatSheet,
	runCanteensOf,
	teamCanteens,
} from "../src/index";
import { defined, pluginSource, texts } from "./plugin-source";

// Canteens by kind: what a run reports, what an older run says without them,
// and the plugin's own list of kinds. Example data only.

const RUN = {
	bots: { shared: {}, used: { ammo: 2 } },
	shared: { crits: 1 },
	used: { crits: 4, uber: 2 },
	waves: [
		{ shared: {}, used: { crits: 1 }, wave: 1 },
		{ shared: { crits: 1 }, used: { crits: 3, uber: 2 }, wave: 3 },
	],
};

describe("a run's canteens", () => {
	test("are read as they are sent", () => {
		expect(runCanteensOf(RUN)).toEqual(RUN);
	});

	test("a kind, a wave or a count that makes no sense is dropped", () => {
		expect(
			runCanteensOf({
				used: { crits: -1, jetpack: 3, uber: 1 },
				waves: [
					{ used: { uber: 1 }, wave: 0 },
					{ used: {}, wave: 2 },
					"wave 4",
				],
			})
		).toEqual({
			bots: { shared: {}, used: {} },
			shared: {},
			used: { uber: 1 },
			waves: [],
		});
	});

	test("an older run has none, which is not a run without canteens", () => {
		expect(runCanteensOf(undefined)).toBeNull();
		expect(runCanteensOf({})).not.toBeNull();
	});

	test("a long run keeps its last waves", () => {
		const waves = Array.from({ length: CANTEEN_MAX_WAVES + 1 }, (_, index) => ({
			shared: {},
			used: { uber: 1 },
			wave: index + 1,
		}));
		const kept = runCanteensOf({ waves })?.waves ?? [];
		expect(kept).toHaveLength(CANTEEN_MAX_WAVES);
		expect(kept[0]?.wave).toBe(2);
	});
});

describe("a merc's tally", () => {
	test("an older run has the totals and no kinds", () => {
		const tally = canteenTally({ canteensShared: 1, canteensUsed: 5 }, null);
		expect(tally).toEqual({ shared: 1, used: 5 });
		expect(tally && "kinds" in tally).toBe(false);
	});

	test("a run that counted kinds has both, and the total may be higher", () => {
		expect(canteenTally({ canteensUsed: 7 }, RUN)).toEqual({
			kinds: { shared: RUN.shared, used: RUN.used, waves: RUN.waves },
			shared: 1,
			used: 7,
		});
		// Never below its kinds.
		expect(canteenTally(undefined, RUN)?.used).toBe(6);
	});

	test("no canteens: no tally", () => {
		expect(canteenTally({ canteensUsed: 0 }, undefined)).toBeUndefined();
		expect(canteenTally({}, {})).toBeUndefined();
	});

	test("goes through the match answer unchanged", () => {
		const merc = {
			avatarUrl: null,
			canteens: canteenTally({ canteensUsed: 7 }, RUN),
			classId: "medic",
			damage: 1,
			displayName: "Merc One",
			healing: 2,
			playerId: "76561198000000001",
			robots: 3,
			you: true,
		};
		const [parsed] = parseMatchSquad([merc]);
		expect(parsed as unknown).toEqual(merc);
		expect(parseCanteenTally(merc.canteens)).toEqual(merc.canteens);
	});

	test("the team adds up its mercs, kinds known or not", () => {
		expect(
			teamCanteens([
				canteenTally({ canteensUsed: 6 }, RUN),
				canteenTally({ canteensUsed: 1 }, { used: { ammo: 1 } }),
				canteenTally({ canteensUsed: 3 }, undefined),
				undefined,
			])
		).toEqual({
			kinds: {
				shared: { crits: 1 },
				used: { ammo: 1, crits: 4, uber: 2 },
				waves: [],
			},
			shared: 1,
			used: 10,
		});
		expect(teamCanteens([undefined])).toBeUndefined();
	});
});

describe("the bots and the player's own numbers", () => {
	test("each merc reports the same bots: the highest count, not the sum", () => {
		expect(
			botCanteens([
				{ bots: { used: { ammo: 2, crits: 1 } } },
				{ bots: { used: { ammo: 3 } } },
				undefined,
			])
		).toEqual({ shared: {}, used: { ammo: 3, crits: 1 } });
		expect(botCanteens([{ used: { uber: 1 } }, undefined])).toBeUndefined();
	});

	test("the most used kind", () => {
		expect(mostUsedCanteen({ ammo: 2, crits: 5, uber: 2 })).toBe("crits");
		expect(mostUsedCanteen({})).toBeNull();
		expect(
			canteensByCount({ ammo: 2, crits: 5, uber: 2 }).map(({ kind }) => kind)
		).toEqual(["crits", "uber", "ammo"]);
	});

	test("a stat sheet has the kinds only when it counts any", () => {
		const sheet = { career: {}, season: {}, steamId: "76561198000000001" };
		const canteens = { shared: {}, used: { crits: 2 } };
		expect(parsePlayerStatSheet({ ...sheet, canteens })?.canteens).toEqual(
			canteens
		);
		const older = parsePlayerStatSheet(sheet);
		expect(older && "canteens" in older).toBe(false);
	});
});

describe("the plugin's copy", () => {
	test("has the same kinds in the same order, each with a name here", () => {
		const source = pluginSource("canteens.inc");
		expect(texts(source, "g_RenownCanteenKinds")).toEqual([...CANTEEN_KINDS]);
		expect(Object.keys(CANTEEN_LABELS).sort()).toEqual(
			[...CANTEEN_KINDS].sort()
		);
	});

	test("lists as many waves as the API takes", () => {
		expect(defined(pluginSource("common.inc"), "RENOWN_MAX_WAVE_RECORDS")).toBe(
			String(CANTEEN_MAX_WAVES)
		);
	});
});
