import { describe, expect, test } from "bun:test";

import {
	DEBRIEF_LIMITS,
	debriefBonusRolls,
	debriefCompletionXp,
	debriefRevealOrder,
	debriefXpTotal,
	parseRunDebrief,
} from "../src/index";

const GOOD = {
	completion: { baseXp: 600, multiplier: 2 },
	difficulty: "advanced",
	firstClear: true,
	goals: [
		{
			detail: "The bomb never got past the gate.",
			id: "hold",
			label: "Hold the line",
			met: true,
		},
		{
			detail: "Pick up 95% of credits.",
			id: "cash",
			label: "Penny pincher",
			met: false,
			score: "91% of credits",
		},
	],
	pass: {
		after: { level: 32, xp: 400, xpForLevel: 13_500 },
		before: { level: 31, xp: 12_000, xpForLevel: 13_500 },
	},
	squad: [
		{
			displayName: "Heavy",
			drops: [
				{
					count: 2,
					itemId: "token:class:freelance:heavy",
					kind: "token",
					source: "run",
				},
			],
			playerId: "a",
			xp: { completion: 1200, credits: 900, stars: 250 },
		},
		{
			avatarUrl: "https://avatars.example/me.jpg",
			displayName: "Me",
			drops: [
				{
					count: 1,
					itemId: "meteor_shower",
					kind: "spell",
					source: "goal",
					goalId: "hold",
				},
				{ count: 8, kind: "bars", source: "completion" },
			],
			playerId: "b",
			you: true,
			xp: {
				completion: 1200,
				contracts: 300,
				credits: 1000,
				haul: 0,
				stars: 250,
			},
		},
	],
};

describe("parseRunDebrief", () => {
	test("reads a full debrief", () => {
		const debrief = parseRunDebrief(GOOD);
		expect(debrief).not.toBeNull();
		expect(debrief?.difficulty).toBe("advanced");
		expect(debrief?.squad).toHaveLength(2);
		expect(debrief?.squad[1]?.drops[0]).toEqual({
			count: 1,
			goalId: "hold",
			itemId: "meteor_shower",
			kind: "spell",
			source: "goal",
		});
		expect(debrief?.goals[1]?.score).toBe("91% of credits");
		expect(debrief?.pass?.before.level).toBe(31);
	});

	test("is null without a squad, so the plain report shows", () => {
		expect(parseRunDebrief(null)).toBeNull();
		expect(parseRunDebrief({ goals: [] })).toBeNull();
		expect(parseRunDebrief({ squad: [{ displayName: "No id" }] })).toBeNull();
	});

	test("drops what it cannot show", () => {
		const debrief = parseRunDebrief({
			squad: [
				{
					drops: [
						{ count: 1, itemId: "token:hat:elite:medic", kind: "token" },
						{ count: 1, itemId: "<script>", kind: "spell" },
						{ count: 0, kind: "shards" },
						{ count: 3, kind: "cash" },
						{ count: 2, kind: "ducks" },
						{ count: 5, kind: "shards" },
					],
					playerId: "a",
				},
			],
		});
		// A run saved before Renown had one currency: 5 of the old drop are
		// 1 bar (SHARDS_PER_BAR).
		expect(debrief?.squad[0]?.drops).toEqual([
			{ count: 1, goalId: null, itemId: null, kind: "bars", source: "run" },
		]);
	});

	test("an old drop reads as bars, rounded up", () => {
		const debrief = parseRunDebrief({
			squad: [
				{
					drops: [
						{ count: 40, kind: "shards" },
						{ count: 3, kind: "shards" },
						{ count: 2, kind: "bars" },
					],
					playerId: "a",
				},
			],
		});
		expect(debrief?.squad[0]?.drops.map((drop) => drop.count)).toEqual([
			8, 1, 2,
		]);
		expect(debrief?.squad[0]?.drops.every((drop) => drop.kind === "bars")).toBe(
			true
		);
	});

	test("a goal drop names only a goal that exists", () => {
		const debrief = parseRunDebrief({
			goals: [{ id: "hold", label: "Hold the line", met: true }],
			squad: [
				{
					drops: [
						{ count: 1, goalId: "made-up", kind: "bars", source: "goal" },
					],
					playerId: "a",
				},
			],
		});
		expect(debrief?.squad[0]?.drops[0]?.goalId).toBeNull();
	});

	test("only one merc is the reader", () => {
		const debrief = parseRunDebrief({
			squad: [
				{ playerId: "a", you: true },
				{ playerId: "b", you: true },
			],
		});
		expect(debrief?.squad.map((merc) => merc.you)).toEqual([true, false]);
	});

	test("keeps to its limits and refuses odd values", () => {
		const debrief = parseRunDebrief({
			completion: { baseXp: -5, multiplier: 2 },
			difficulty: "impossible",
			goals: Array.from({ length: 9 }, (_, index) => ({
				id: `g${index}`,
				label: "Goal",
			})),
			squad: Array.from({ length: 30 }, (_, index) => ({
				avatarUrl: "http://plain.example/a.png",
				drops: Array.from({ length: 40 }, () => ({ count: 1, kind: "bars" })),
				playerId: `p${index}`,
				xp: { credits: Number.NaN, stars: 1e12 },
			})),
		});
		expect(debrief?.completion).toBeNull();
		expect(debrief?.difficulty).toBeNull();
		expect(debrief?.goals).toHaveLength(DEBRIEF_LIMITS.goals);
		expect(debrief?.squad).toHaveLength(DEBRIEF_LIMITS.squad);
		expect(debrief?.squad[0]?.drops).toHaveLength(DEBRIEF_LIMITS.drops);
		expect(debrief?.squad[0]?.avatarUrl).toBeNull();
		expect(debrief?.squad[0]?.xp.credits).toBe(0);
		expect(debrief?.squad[0]?.xp.stars).toBe(1_000_000);
	});
});

describe("debrief sums", () => {
	const debrief = parseRunDebrief(GOOD);
	if (!debrief) {
		throw new Error("fixture must parse");
	}

	test("total XP adds every line", () => {
		const reader = debrief.squad.find((merc) => merc.you);
		expect(reader && debriefXpTotal(reader)).toBe(2750);
	});

	test("first clear doubles the completion bonus", () => {
		expect(debriefCompletionXp(debrief)).toBe(1200);
		expect(debriefCompletionXp({ completion: null })).toBe(0);
	});

	test("one bonus roll per goal met", () => {
		expect(debriefBonusRolls(debrief)).toBe(1);
	});

	test("the reader is revealed last", () => {
		expect(
			debriefRevealOrder(debrief.squad).map((merc) => merc.playerId)
		).toEqual(["a", "b"]);
		const flipped = [...debrief.squad].reverse();
		expect(debriefRevealOrder(flipped).map((merc) => merc.playerId)).toEqual([
			"a",
			"b",
		]);
	});
});
