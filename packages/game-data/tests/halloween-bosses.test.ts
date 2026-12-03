import { describe, expect, test } from "bun:test";

import {
	HALLOWEEN_BOSS_CLASS,
	HALLOWEEN_BOSS_DEFEATED_EVENT,
	HALLOWEEN_BOSS_GAME_IDS,
	HALLOWEEN_BOSS_ID_PREFIX,
	HALLOWEEN_BOSS_POINTS,
	HALLOWEEN_BOSSES,
	type HalloweenBossReportFields,
	halloweenBoss,
	halloweenBossByGameId,
	halloweenBossContractFilters,
	halloweenBossHealth,
	halloweenBossLogTotals,
	halloweenBossPoints,
	halloweenBossReportProblem,
	isHalloweenBossId,
	isHalloweenBossNamespace,
} from "../src/index";

// The same pattern as ROBOT_ID_PATTERN: a boss id is stored as a robot id.
const ROBOT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

describe("the Halloween boss roster", () => {
	test("lists the four bosses the plugin brings, in its order", () => {
		expect(HALLOWEEN_BOSSES.map((boss) => boss.gameId)).toEqual([
			...HALLOWEEN_BOSS_GAME_IDS,
		]);
		expect(HALLOWEEN_BOSSES.map((boss) => boss.id)).toEqual([
			"halloween-horsemann",
			"halloween-monoculus",
			"halloween-merasmus",
			"halloween-skeleton-king",
		]);
	});

	test("every boss has a page the Book can draw", () => {
		for (const boss of HALLOWEEN_BOSSES) {
			expect(boss.id.startsWith(HALLOWEEN_BOSS_ID_PREFIX)).toBe(true);
			expect(ROBOT_ID.test(boss.id)).toBe(true);
			expect(boss.id.length).toBeLessThanOrEqual(47);
			expect(boss.name.length).toBeGreaterThan(0);
			expect(boss.name.length).toBeLessThanOrEqual(63);
			expect(boss.about.length).toBeGreaterThan(20);
			expect(boss.fights.length).toBeGreaterThan(0);
			expect(boss.model.endsWith(".mdl")).toBe(true);
			expect(boss.baseHealth).toBeGreaterThan(0);
			expect(boss.healthPerMerc).toBeGreaterThan(0);
			// No em dashes in copy.
			expect(`${boss.about}${boss.fights.join("")}`).not.toContain("—");
		}
	});

	test("finds a boss by Book id and by game id", () => {
		expect(halloweenBoss("halloween-merasmus")?.name).toBe("Merasmus");
		expect(halloweenBoss("merasmus")).toBeUndefined();
		expect(halloweenBossByGameId("skeleton_king")?.id).toBe(
			"halloween-skeleton-king"
		);
		expect(halloweenBossByGameId("halloween-skeleton-king")).toBeUndefined();
		expect(isHalloweenBossId("halloween-monoculus")).toBe(true);
		expect(isHalloweenBossId("halloween-pumpkin")).toBe(false);
		expect(isHalloweenBossId(7)).toBe(false);
		// The whole prefix is closed to robots, also for ids no boss has.
		expect(isHalloweenBossNamespace("halloween-pumpkin")).toBe(true);
		expect(isHalloweenBossNamespace("giant-halloween-soldier")).toBe(false);
	});

	test("health grows with the mercs on RED, counting at least one", () => {
		const merasmus = halloweenBoss("halloween-merasmus");
		if (!merasmus) throw new Error("no Merasmus");
		expect(halloweenBossHealth(merasmus, 1)).toBe(7800);
		expect(halloweenBossHealth(merasmus, 6)).toBe(16_800);
		expect(halloweenBossHealth(merasmus, 0)).toBe(7800);
		expect(halloweenBossHealth(merasmus, Number.NaN)).toBe(7800);
	});
});

function entry(
	fields: Partial<HalloweenBossReportFields> = {}
): HalloweenBossReportFields {
	return {
		boss: true,
		class: HALLOWEEN_BOSS_CLASS,
		destroyed: 0,
		giant: false,
		icon: "",
		id: "halloween-monoculus",
		name: "MONOCULUS!",
		seen: 1,
		...fields,
	};
}

describe("halloweenBossReportProblem", () => {
	test("accepts every boss as the plugin reports it", () => {
		for (const boss of HALLOWEEN_BOSSES) {
			expect(
				halloweenBossReportProblem(entry({ id: boss.id, name: boss.name }))
			).toBeUndefined();
		}
		expect(
			halloweenBossReportProblem(entry({ destroyed: 1, seen: 0 }))
		).toBeUndefined();
	});

	test("refuses a made-up boss, a wrong name and a wrong shape", () => {
		expect(halloweenBossReportProblem(entry({ id: "halloween-pumpkin" }))).toBe(
			"Not a Halloween boss"
		);
		expect(halloweenBossReportProblem(entry({ id: "monoculus" }))).toBe(
			"Not a Halloween boss"
		);
		expect(halloweenBossReportProblem(entry({ name: "Merasmus" }))).toBe(
			"Halloween boss name does not match its id"
		);
		for (const wrong of [{ giant: true }, { boss: false }, { icon: "tank" }]) {
			expect(halloweenBossReportProblem(entry(wrong))).toBe(
				"A Halloween boss is a boss with no icon"
			);
		}
		expect(halloweenBossReportProblem(entry({ destroyed: 0, seen: 0 }))).toBe(
			"Robot entry reports nothing"
		);
	});
});

describe("the boss pages of a Book", () => {
	test("meeting a boss pays some points, the first defeat pays more", () => {
		expect(halloweenBossPoints([])).toBe(0);
		expect(
			halloweenBossPoints([{ defeated: 0, id: "halloween-horsemann" }])
		).toBe(HALLOWEEN_BOSS_POINTS.met);
		expect(
			halloweenBossPoints([
				{ defeated: 3, id: "halloween-horsemann" },
				{ defeated: 0, id: "halloween-merasmus" },
			])
		).toBe(2 * HALLOWEEN_BOSS_POINTS.met + HALLOWEEN_BOSS_POINTS.defeated);
	});

	test("a boss counts once, and an id outside the roster not at all", () => {
		expect(
			halloweenBossPoints([
				{ defeated: 1, id: "halloween-merasmus" },
				{ defeated: 9, id: "halloween-merasmus" },
				{ defeated: 5, id: "halloween-pumpkin" },
				{ defeated: 5, id: "tank" },
			])
		).toBe(HALLOWEEN_BOSS_POINTS.met + HALLOWEEN_BOSS_POINTS.defeated);
		const all = HALLOWEEN_BOSSES.map((boss) => ({ defeated: 1, id: boss.id }));
		expect(halloweenBossPoints(all)).toBe(
			HALLOWEEN_BOSSES.length *
				(HALLOWEEN_BOSS_POINTS.met + HALLOWEEN_BOSS_POINTS.defeated)
		);
	});

	test("totals add up the log", () => {
		expect(halloweenBossLogTotals([])).toEqual({
			defeated: 0,
			kindsDefeated: 0,
			kindsSeen: 0,
			seen: 0,
		});
		expect(
			halloweenBossLogTotals([
				{ defeated: 2, seen: 5 },
				{ defeated: 0, seen: 1 },
			])
		).toEqual({ defeated: 2, kindsDefeated: 1, kindsSeen: 2, seen: 6 });
	});
});

describe("boss contracts", () => {
	test("name one boss by its game id, or any boss", () => {
		expect(HALLOWEEN_BOSS_DEFEATED_EVENT).toBe("renown_boss_defeated");
		expect(halloweenBossContractFilters("merasmus")).toEqual({
			halloween_boss: "merasmus",
		});
		expect(halloweenBossContractFilters()).toEqual({});
	});
});
