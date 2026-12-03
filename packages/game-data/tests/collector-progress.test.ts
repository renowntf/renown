import { describe, expect, test } from "bun:test";

import {
	COLLECTOR_POINTS,
	COLLECTOR_TOKEN_TIERS,
	type CollectorInputs,
	collectorBreakdown,
	collectorOwned,
	collectorPoints,
	collectorStanding,
	collectorStrike,
	collectorTokenTier,
	EMPTY_COLLECTOR_BREAKDOWN,
	HALLOWEEN_BOSS_POINTS,
	MVM_MISSIONS,
	TOKEN_TIERS,
} from "../src/index";
import { MVM_ROBOTS_GENERATED } from "../src/mvm-robots.generated";

const none: CollectorInputs = {
	bosses: [],
	clearedMissionIds: [],
	imprints: 0,
	logged: [],
	medals: 0,
	seasonLevel: 0,
	spells: 0,
	tokens: [],
};

describe("Collector points", () => {
	test("token tiers match the game's tiers", () => {
		expect([...COLLECTOR_TOKEN_TIERS]).toEqual(TOKEN_TIERS.map((t) => t.id));
		expect(collectorTokenTier("class:elite:pyro")).toBe(3);
		expect(collectorTokenTier("weapon:freelance:melee")).toBe(0);
		expect(collectorTokenTier("class:elite:civilian")).toBe(-1);
		expect(collectorTokenTier("weapon:gold:melee")).toBe(-1);
	});

	test("an empty Book is worth nothing and level 1", () => {
		const breakdown = collectorBreakdown(none);
		expect(breakdown).toEqual(EMPTY_COLLECTOR_BREAKDOWN);
		const standing = collectorStanding(null, breakdown, []);
		expect(standing.level).toBe(1);
		expect(standing.titles).toEqual([]);
		expect(standing.collectorsRed).toBe(false);
	});

	test("each chapter pays its points", () => {
		const breakdown = collectorBreakdown({
			...none,
			imprints: 2,
			medals: 3,
			seasonLevel: 26,
			spells: 4,
			tokens: [
				"class:freelance:pyro",
				"class:elite:pyro",
				"class:elite:pyro",
				"weapon:commando:primary",
				"class:elite:civilian",
			],
		});
		expect(breakdown.medals).toBe(3 * COLLECTOR_POINTS.medal);
		expect(breakdown.grades).toBe(2 * COLLECTOR_POINTS.grade);
		expect(breakdown.spells).toBe(40);
		expect(breakdown.imprints).toBe(40);
		// One mount per key: 2 + 16 + 8.
		expect(breakdown.tokens).toBe(26);
	});

	test("a cleared mission stamps its map and logs every robot it sends", () => {
		const mission = MVM_MISSIONS[0];
		if (!mission) throw new Error("no missions");
		const onMap = MVM_MISSIONS.filter((m) => m.mapId === mission.mapId);
		const one = collectorBreakdown({
			...none,
			clearedMissionIds: [mission.popfile],
		});
		const expectedRobots = MVM_ROBOTS_GENERATED.filter((robot) =>
			robot.missions.some((s) => s.missionId === mission.popfile)
		).reduce((sum, robot) => sum + COLLECTOR_POINTS.robot[robot.kind], 0);
		expect(one.robots).toBe(expectedRobots);
		expect(one.robots).toBeGreaterThan(0);
		expect(one.stamps).toBe(
			COLLECTOR_POINTS.stamp +
				(onMap.length === 1 ? COLLECTOR_POINTS.stampComplete : 0)
		);
		const all = collectorBreakdown({
			...none,
			clearedMissionIds: onMap.map((m) => m.popfile),
		});
		expect(all.stamps).toBe(
			COLLECTOR_POINTS.stamp + COLLECTOR_POINTS.stampComplete
		);
	});

	test("the robot log logs robots, nameless giants as giant-<class>", () => {
		const giant = MVM_ROBOTS_GENERATED.find((r) => r.id === "giant-heavy");
		const logged = collectorBreakdown({
			...none,
			logged: [
				{ giant: true, id: "heavy" },
				{ giant: false, id: "not-a-roster-robot" },
			],
		});
		expect(logged.robots).toBe(giant ? COLLECTOR_POINTS.robot[giant.kind] : 0);
	});

	test("Halloween bosses pay for meeting and again for the first defeat", () => {
		const inputs: CollectorInputs = {
			...none,
			bosses: [
				{ defeated: 2, id: "halloween-merasmus" },
				{ defeated: 0, id: "halloween-monoculus" },
				{ defeated: 4, id: "not-a-boss" },
			],
		};
		const breakdown = collectorBreakdown(inputs);
		expect(breakdown.bosses).toBe(
			2 * HALLOWEEN_BOSS_POINTS.met + HALLOWEEN_BOSS_POINTS.defeated
		);
		expect(breakdown.robots).toBe(0);
		expect(collectorPoints(breakdown)).toBe(breakdown.bosses);
		// Only a defeated boss can be featured on a profile.
		expect([...collectorOwned(inputs).bosses]).toEqual(["halloween-merasmus"]);
	});

	test("milestones give titles, are kept, and level 50 is Collector's red", () => {
		const breakdown = { ...EMPTY_COLLECTOR_BREAKDOWN, robots: 200 };
		const standing = collectorStanding("x", breakdown, []);
		expect(collectorPoints(breakdown)).toBe(200);
		expect(standing.level).toBe(11);
		expect(standing.titles).toEqual(["Pack Rat", "Hoarder"]);
		expect(standing.title).toBe("Hoarder");
		// Points dropped later: kept milestones stay.
		const later = collectorStanding("x", EMPTY_COLLECTOR_BREAKDOWN, [5, 10]);
		expect(later.level).toBe(1);
		expect(later.titles).toEqual(["Pack Rat", "Hoarder"]);
		const top = collectorStanding("x", { ...breakdown, robots: 100_000 }, []);
		expect(top.level).toBe(50);
		expect(top.collectorsRed).toBe(true);
		expect(top.titles.at(-1)).toBe("Mann Co. Collector");
		expect(collectorStrike(10)?.title).toBe("Hoarder");
		expect(collectorStrike(11)).toBeNull();
	});
});
