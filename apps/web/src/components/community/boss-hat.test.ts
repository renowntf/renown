import { describe, expect, test } from "bun:test";
import {
	DEFAULT_COMMUNITY_GOALS,
	robotById,
	SMISSMAS_ROBOT_HAT,
} from "@renown/game-data";

import {
	BOSS_HAT_BADGE,
	type BossHat,
	bossBadges,
	bossHat,
	bossLore,
	goalBossHat,
} from "./boss-hat";

const HAT_WORD = /\bhats?\b/i;
const WORN: BossHat = { line: "It wears a hat.", models: ["hat"] };

describe("the season's hat on a boss", () => {
	test("a class robot wears the cut TF2 makes for its class", () => {
		expect(bossHat(robotById("giant-heavy"), true)?.models).toEqual([
			"player/items/all_class/xms_santa_hat_heavy",
		]);
		expect(bossHat(robotById("giant-demoknight"), true)?.models).toEqual([
			"player/items/all_class/xms_santa_hat_demo",
		]);
		expect(bossHat(robotById("giant-heavy"), true)?.line).toContain(
			SMISSMAS_ROBOT_HAT
		);
	});

	test("a Tank and a Sentry Buster never wear it", () => {
		expect(bossHat(robotById("tank"), true)).toBeNull();
		expect(bossHat(robotById("sentry-buster"), true)).toBeNull();
	});

	test("no boss wears it outside the festive season", () => {
		for (const goal of DEFAULT_COMMUNITY_GOALS) {
			expect(goalBossHat(goal, false)).toBeNull();
		}
	});

	test("the hat's icon shows by the name only while the boss wears the hat", () => {
		const badges = [BOSS_HAT_BADGE, "festive/festive-minigun.webp"];
		expect(bossBadges(badges, null)).toEqual(["festive/festive-minigun.webp"]);
		expect(bossBadges(badges, WORN)).toEqual(badges);
		expect(bossBadges(undefined, WORN)).toEqual([]);
	});

	test("the lore gains the hat's line only while the boss wears the hat", () => {
		expect(bossLore("It hauls a sack.", null)).toBe("It hauls a sack.");
		expect(bossLore("It hauls a sack.", WORN)).toBe(
			"It hauls a sack. It wears a hat."
		);
	});

	test("no boss's own lore names the hat: only the page adds that line", () => {
		for (const goal of DEFAULT_COMMUNITY_GOALS) {
			expect(goal.boss.flavour).not.toContain(SMISSMAS_ROBOT_HAT);
			expect(goal.boss.flavour).not.toMatch(HAT_WORD);
		}
	});

	test("a boss says and shows the hat exactly when its model wears it", () => {
		for (const goal of DEFAULT_COMMUNITY_GOALS) {
			const hat = goalBossHat(goal, true);
			const shown = bossBadges(goal.boss.badges, hat);
			expect(shown.includes(BOSS_HAT_BADGE)).toBe(
				Boolean(hat) && (goal.boss.badges ?? []).includes(BOSS_HAT_BADGE)
			);
			expect(
				bossLore(goal.boss.flavour, hat).includes(SMISSMAS_ROBOT_HAT)
			).toBe(Boolean(hat));
		}
	});
});
