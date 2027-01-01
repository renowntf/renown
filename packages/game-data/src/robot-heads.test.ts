import { describe, expect, test } from "bun:test";

import { AOT_ONLY_ROBOTS } from "./aot-robots";
import { MVM_ROBOTS } from "./mvm-robots";
import { ROBOT_CHARGE_CLASSES } from "./robot-charge";
import { parseHeadCount } from "./robot-head-count";
import { robotHeadStill } from "./robot-head-stills";
import {
	bankHeads,
	currentHeadId,
	HEAD_SIZE_RULES,
	HEAD_SIZES,
	headBackpackTotals,
	headCap,
	headDropChance,
	headSizeOf,
	parseHeadBackpack,
	parseHeadSack,
	parseRobotHeadId,
	ROBOT_HEAD_KINDS,
	robotHeadArt,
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
		// A Cursed robot always drops its head, whatever its size.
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

	test("a robot only Attack on Teufort has goes by its entry in the Book", () => {
		expect(robotHeadKind("chrysus:boss")).toEqual({
			className: "Soldier",
			icon: "soldier_burstfire",
			id: "chrysus:boss",
			label: "Chrysus",
			size: "boss",
		});
		// Its class is not the first word of its name.
		expect(robotHeadKind("fire-starter-heavy:robot")).toMatchObject({
			className: "Heavy",
			icon: "heavy_heater_giant",
			label: "Fire Starter Heavy",
		});
		for (const robot of AOT_ONLY_ROBOTS) {
			const size = headSizeOf(robot.kind, robot.icon);
			if (!size) {
				continue;
			}
			const kind = robotHeadKind(robotHeadId(robot.id, size));
			// The saved id does not move, and its size is the one it dropped at.
			expect(kind?.id).toBe(`${robot.id}:${size}`);
			expect(kind?.size).toBe(size);
			expect(kind?.label).toBe(robot.name);
			expect(kind?.className).toBe(robot.className);
			expect(kind && robotHeadArt(kind)).toBe(robotHeadStill(robot));
		}
	});

	test("the plain Heavy's old id is the Heavy's head", () => {
		expect(robotHeadId("heavyweapons", "robot")).toBe("heavy");
		expect(robotHeadId("heavyweapons", "giant")).toBe("giant-heavy");
		expect(currentHeadId("heavyweapons:robot")).toBe("heavy");
		expect(currentHeadId("heavyweapons:giant")).toBe("giant-heavy");
		expect(robotHeadKind("heavyweapons:robot")).toEqual(robotHeadKind("heavy"));
		for (const id of ["heavy", "chrysus:boss", "cyber-scout:giant", "nope"]) {
			expect(currentHeadId(id)).toBe(id);
		}
	});
});

describe("banking a sack", () => {
	test("fills to the cap and melts the rest down for bars", () => {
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
		expect(result.bars).toBe(3 * HEAD_SIZE_RULES.giant.meltBars);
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
		// Heads past the cap stay: only the new one melts.
		expect(result.backpack["captain-punch"]).toBe(99);
		expect(result.heads).toEqual([
			{ count: 1, headId: "captain-punch", kept: 0, melted: 1 },
		]);
		expect(result.bars).toBe(HEAD_SIZE_RULES.boss.meltBars);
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

	test("the Heavy's old and new id add up, in a sack and a backpack", () => {
		expect(
			parseHeadSack([
				{ count: 3, headId: "heavyweapons:robot", kept: 2, melted: 1 },
				{ count: 4, headId: "heavy", kept: 4 },
			])
		).toEqual([{ count: 7, headId: "heavy", kept: 6, melted: 1 }]);
		expect(
			parseHeadBackpack({
				stacks: [
					{ count: 30, headId: "heavyweapons:robot" },
					{ count: 25, headId: "heavy" },
				],
			})?.stacks
		).toEqual([{ count: 55, headId: "heavy" }]);
	});

	test("a backpack shows a stack past its cap whole, and counts it full", () => {
		const backpack = parseHeadBackpack({
			collected: 120,
			meltedBars: 30,
			stacks: [
				{ count: 400, headId: "scout" },
				{ count: 3, headId: "captain-punch" },
				{ count: 0, headId: "pyro" },
			],
		});
		expect(backpack?.stacks).toEqual([
			{ count: 400, headId: "scout" },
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
