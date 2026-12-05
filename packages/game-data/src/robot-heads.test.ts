import { describe, expect, test } from "bun:test";

import { MVM_ROBOTS } from "./mvm-robots";
import { ROBOT_CHARGE_CLASSES } from "./robot-charge";
import {
	bankHeads,
	HEAD_SIZE_RULES,
	HEAD_SIZES,
	headCap,
	headDropChance,
	headBackpackTotals,
	headSizeOf,
	parseHeadBackpack,
	parseHeadCount,
	parseHeadSack,
	parseRobotHeadId,
	ROBOT_HEAD_KINDS,
	robotHeadId,
	robotHeadKind,
} from "./robot-heads";

describe("robot head kinds", () => {
	test("tanks drop no head, busters and bosses get their own size", () => {
		expect(headSizeOf("tank", "tank")).toBeNull();
		expect(headSizeOf("support", "sentry_buster")).toBe("buster");
		expect(headSizeOf("support", "sniper")).toBe("robot");
		expect(headSizeOf("boss", "heavy_chief")).toBe("boss");
		expect(headSizeOf("giant", "soldier_giant")).toBe("giant");
	});

	test("a charged robot gets a second roll for its head", () => {
		// Stock: the size's own chance.
		expect(headDropChance("robot")).toBe(HEAD_SIZE_RULES.robot.dropChance);
		expect(headDropChance("giant", "stock")).toBe(0.4);
		// 1 - (1 - size) x (1 - charge): 6% and 20%, 6% and 70%.
		expect(headDropChance("robot", "overcharged")).toBeCloseTo(0.248, 6);
		expect(headDropChance("robot", "megacharged")).toBeCloseTo(0.718, 6);
		expect(headDropChance("giant", "overcharged")).toBeCloseTo(0.52, 6);
		expect(headDropChance("giant", "megacharged")).toBeCloseTo(0.82, 6);
		// A Chaos robot always drops its head, whatever its size.
		for (const size of HEAD_SIZES) {
			expect(headDropChance(size, "chaos")).toBe(1);
		}
		// Never worse than the same robot uncharged, and each class beats
		// the one below it.
		for (const size of HEAD_SIZES) {
			const chances = ROBOT_CHARGE_CLASSES.map((entry) =>
				headDropChance(size, entry.id)
			);
			expect(chances).toEqual(chances.toSorted((a, b) => a - b));
			expect(chances[0]).toBe(HEAD_SIZE_RULES[size].dropChance);
		}
	});

	test("every Collector's Book robot but the Tank is one kind", () => {
		const ids = ROBOT_HEAD_KINDS.map((kind) => kind.id);
		expect(new Set(ids).size).toBe(ids.length);
		expect(ids).not.toContain("tank");
		const book = MVM_ROBOTS.filter((robot) => robot.kind !== "tank");
		expect(ids.toSorted()).toEqual(book.map((robot) => robot.id).toSorted());
	});

	test("robots that share an icon are still separate heads", () => {
		// Crit Soldier and Soldier share TF2's soldier icon.
		expect(robotHeadKind("crit-soldier")?.label).toBe("Crit Soldier");
		expect(robotHeadKind("soldier")?.label).toBe("Soldier");
		expect(robotHeadKind("giant-rapid-fire-soldier")?.size).toBe("giant");
		expect(robotHeadKind("giant-soldier")?.label).toBe("Giant Soldier");
		expect(robotHeadKind("sentry-buster")?.size).toBe("buster");
		expect(robotHeadKind("sentry-buster")?.className).toBeNull();
		expect(robotHeadKind("captain-punch")?.size).toBe("boss");
	});

	test("the game server's robot ids read as Book heads", () => {
		expect(robotHeadId("giant-rapid-fire-soldier", "giant")).toBe(
			"giant-rapid-fire-soldier"
		);
		// A giant the popfile left unnamed is the Book's giant of its class.
		expect(robotHeadId("soldier", "giant")).toBe("giant-soldier");
		expect(robotHeadId("soldier", "robot")).toBe("soldier");
		expect(robotHeadId("sentry-buster", "buster")).toBe("sentry-buster");
		expect(robotHeadId("cyber-scout", "giant")).toBe("cyber-scout:giant");
	});

	test("Workshop heads keep their size, bad ids do not read", () => {
		const cyber = robotHeadKind("cyber-scout:giant");
		expect(cyber?.label).toBe("Cyber Scout");
		expect(cyber?.icon).toBe("scout");
		expect(headCap("cyber-scout:giant")).toBe(HEAD_SIZE_RULES.giant.cap);
		expect(parseRobotHeadId("Soldier")).toBeNull();
		expect(parseRobotHeadId("soldier:huge")).toBeNull();
		expect(parseRobotHeadId("tank")).toBeNull();
		expect(parseRobotHeadId("not-a-book-robot")).toBeNull();
	});
});

describe("banking a sack", () => {
	test("fills to the cap and melts the rest into scrap", () => {
		const cap = HEAD_SIZE_RULES.giant.cap;
		const result = bankHeads(
			{ "giant-soldier": cap - 2 },
			{ "giant-soldier": 5, scout: 3 }
		);
		expect(result.backpack["giant-soldier"]).toBe(cap);
		expect(result.backpack.scout).toBe(3);
		expect(result.heads[0]).toEqual({
			count: 5,
			headId: "giant-soldier",
			kept: 2,
			melted: 3,
		});
		expect(result.scrap).toBe(3 * HEAD_SIZE_RULES.giant.meltScrap);
	});

	test("each Book robot has its own cap", () => {
		const result = bankHeads(
			{ soldier: HEAD_SIZE_RULES.robot.cap },
			{ "crit-soldier": 2, soldier: 1 }
		);
		expect(result.backpack["crit-soldier"]).toBe(2);
		expect(result.heads.find((head) => head.headId === "soldier")?.melted).toBe(
			1
		);
	});

	test("a full backpack melts everything and drops junk", () => {
		const result = bankHeads(
			{ "captain-punch": 99 },
			{ "captain-punch": 1, nope: 4, scout: 0, tank: 2 }
		);
		expect(result.backpack["captain-punch"]).toBe(HEAD_SIZE_RULES.boss.cap);
		expect(result.heads).toEqual([
			{ count: 1, headId: "captain-punch", kept: 0, melted: 1 },
		]);
		expect(result.scrap).toBe(HEAD_SIZE_RULES.boss.meltScrap);
	});
});

describe("reading answers", () => {
	test("a sack sorts bosses first and fixes kept past count", () => {
		const heads = parseHeadSack([
			{ count: 4, headId: "scout", kept: 4 },
			{ count: 1, headId: "captain-punch", kept: 9 },
			{ count: 2, headId: "BAD" },
		]);
		expect(heads.map((head) => head.headId)).toEqual([
			"captain-punch",
			"scout",
		]);
		expect(heads[0]?.kept).toBe(1);
		expect(parseHeadSack(undefined)).toEqual([]);
	});

	test("a backpack caps each stack and counts full kinds", () => {
		const backpack = parseHeadBackpack({
			collected: 120,
			meltedScrap: 30,
			stacks: [
				{ count: 400, headId: "scout" },
				{ count: 3, headId: "captain-punch" },
				{ count: 0, headId: "pyro" },
			],
		});
		expect(backpack?.stacks).toEqual([
			{ count: headCap("scout"), headId: "scout" },
			{ count: 3, headId: "captain-punch" },
		]);
		const totals = headBackpackTotals(backpack ?? { stacks: [] });
		expect(totals.full).toBe(1);
		expect(totals.kinds).toBe(2);
		expect(totals.total).toBe(ROBOT_HEAD_KINDS.length);
		expect(parseHeadBackpack("x")).toBeNull();
	});

	test("a Head count keeps the mercs with ids and one reader", () => {
		const count = parseHeadCount({
			squad: [
				{
					avatarUrl: "http://insecure.example/a.png",
					classId: "soldier",
					displayName: "Ace",
					heads: [{ count: 2, headId: "scout", kept: 2 }],
					playerId: "76561198000000001",
					you: true,
				},
				{ displayName: "No id", heads: [] },
				{
					classId: null,
					displayName: "",
					heads: "junk",
					playerId: "76561198000000002",
					you: true,
				},
			],
		});
		expect(count?.squad).toHaveLength(2);
		expect(count?.squad[0]?.avatarUrl).toBeNull();
		expect(count?.squad[0]?.heads).toEqual([
			{ count: 2, headId: "scout", kept: 2, melted: 0 },
		]);
		expect(count?.squad[1]?.displayName).toBe("Merc");
		expect(count?.squad[1]?.you).toBe(false);
		expect(count?.squad[1]?.heads).toEqual([]);
	});

	test("a Head count with no heads, or none at all, is null", () => {
		expect(
			parseHeadCount({
				squad: [{ heads: [], playerId: "76561198000000001", you: true }],
			})
		).toBeNull();
		expect(parseHeadCount(null)).toBeNull();
		expect(parseHeadCount({ squad: "x" })).toBeNull();
	});
});
