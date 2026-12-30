import { describe, expect, test } from "bun:test";

import {
	AOT_ONLY_ROBOTS,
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

	test("a cleared mission stamps its map and collects no robots", () => {
		const mission = MVM_MISSIONS[0];
		if (!mission) throw new Error("no missions");
		const onMap = MVM_MISSIONS.filter((m) => m.mapId === mission.mapId);
		const inputs: CollectorInputs = {
			...none,
			clearedMissionIds: [mission.popfile],
		};
		const one = collectorBreakdown(inputs);
		// Robots are collected by meeting them on a wave, never by a clear
		// alone.
		expect(one.robots).toBe(0);
		expect(collectorOwned(inputs).robots.size).toBe(0);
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

	test("a robot is collected once met, nameless giants as giant-<class>", () => {
		const giant = MVM_ROBOTS_GENERATED.find((r) => r.id === "giant-heavy");
		const [met, never] = MVM_ROBOTS_GENERATED.filter(
			(r) => !r.id.startsWith("giant-")
		);
		const [aot] = AOT_ONLY_ROBOTS;
		if (!(giant && met && never && aot)) throw new Error("no example robots");
		const inputs: CollectorInputs = {
			...none,
			logged: [
				// Destroyed but never reported seen: what it unlocked stays.
				{ destroyed: 3, giant: true, id: "heavy", seen: 0 },
				// Met and never destroyed.
				{ destroyed: 0, giant: false, id: met.id, seen: 1 },
				{ destroyed: 0, giant: false, id: never.id, seen: 0 },
				// A robot only Attack on Teufort sends.
				{ destroyed: 0, giant: false, id: aot.id, seen: 2 },
				{ destroyed: 1, giant: false, id: "not-a-roster-robot", seen: 1 },
			],
		};
		expect(collectorBreakdown(inputs).robots).toBe(
			COLLECTOR_POINTS.robot[giant.kind] +
				COLLECTOR_POINTS.robot[met.kind] +
				COLLECTOR_POINTS.robot[aot.kind]
		);
		expect(collectorOwned(inputs).robots).toEqual(
			new Set(["giant-heavy", met.id, aot.id])
		);
	});

	test("the Heavy logged under its old id is the Book's Heavy", () => {
		const met = (giant: boolean) =>
			collectorOwned({
				...none,
				logged: [
					{ destroyed: 0, giant, id: "heavyweapons", seen: 1 },
					{ destroyed: 0, giant, id: "heavy", seen: 1 },
				],
			}).robots;
		expect(met(false)).toEqual(new Set(["heavy"]));
		expect(met(true)).toEqual(new Set(["giant-heavy"]));
	});

	test("meeting a robot again, or destroying it, pays nothing more", () => {
		const [robot] = MVM_ROBOTS_GENERATED;
		if (!robot) throw new Error("no example robots");
		const worth = (seen: number, destroyed: number) =>
			collectorBreakdown({
				...none,
				logged: [{ destroyed, giant: false, id: robot.id, seen }],
			}).robots;
		expect(worth(1, 0)).toBe(COLLECTOR_POINTS.robot[robot.kind]);
		expect(worth(40, 25)).toBe(worth(1, 0));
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
