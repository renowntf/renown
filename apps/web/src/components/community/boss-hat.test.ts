import { describe, expect, test } from "bun:test";
import {
	bossHeadStill,
	DEFAULT_COMMUNITY_GOALS,
	loadoutInSeasonHat,
	robotById,
	robotPreview,
	SMISSMAS_ROBOT_HAT,
} from "@renown/game-data";

import { bossArt } from "./boss-art";
import {
	BOSS_HAT_BADGE,
	type BossHat,
	bossBadges,
	bossHat,
	bossLore,
	goalBossHat,
	hatWorn,
	previewWithHat,
} from "./boss-hat";

const HAT_WORD = /\bhats?\b/i;
const WORN: BossHat = { models: ["hat"] };
const NICK = { flavour: "It hauls a sack.", name: "Saint Nickel" };

describe("the season's hat on a boss", () => {
	test("a class robot wears the cut TF2 makes for its class", () => {
		expect(bossHat(robotById("giant-heavy"), true)?.models).toEqual([
			"player/items/all_class/xms_santa_hat_heavy",
		]);
		expect(bossHat(robotById("giant-demoknight"), true)?.models).toEqual([
			"player/items/all_class/xms_santa_hat_demo",
		]);
	});

	test("a boss's head picture wears the hat its model wears", () => {
		for (const goal of DEFAULT_COMMUNITY_GOALS) {
			const robot = robotById(goal.boss.robotId);
			if (!robot) {
				throw new Error(`No robot ${goal.boss.robotId}`);
			}
			const hat = bossHat(robot, true);
			const drawn = loadoutInSeasonHat(robot.loadout)?.items.at(-1)?.model;
			expect(drawn).toBe(hat?.models[0]);
			expect(bossArt(goal, true).icon).toBe(bossHeadStill(robot, true));
			expect(bossArt(goal).icon).toBe(bossHeadStill(robot, false));
		}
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
		expect(bossBadges(undefined, WORN)).toEqual([BOSS_HAT_BADGE]);
		expect(bossBadges(undefined, null)).toEqual([]);
	});

	test("a weekly boss that wears the hat shows its icon without listing it", () => {
		const own = ["festive/festive-rocket-launcher.webp"];
		expect(bossBadges(own, WORN)).toEqual([BOSS_HAT_BADGE, ...own]);
		expect(bossBadges(own, null)).toEqual(own);
	});

	test("the lore gains the hat's line only while the boss wears the hat", () => {
		expect(bossLore(NICK, null)).toBe("It hauls a sack.");
		expect(bossLore(NICK, WORN)).toBe(
			`It hauls a sack. Saint Nickel wears a ${SMISSMAS_ROBOT_HAT} for the occasion.`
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
			expect(shown.includes(BOSS_HAT_BADGE)).toBe(Boolean(hat));
			expect(bossLore(goal.boss, hat).includes(SMISSMAS_ROBOT_HAT)).toBe(
				Boolean(hat)
			);
		}
	});
});

describe("the boss's robot with the hat on", () => {
	const robot = robotById("giant-deflector-heavy");
	if (!robot?.loadout) {
		throw new Error("the roster has no Giant Deflector Heavy");
	}
	const { loadout } = robot;
	const preview = robotPreview(loadout);
	const ownHat = loadout.items.find((item) => item.head)?.model;
	const hat = bossHat(robot, true) as BossHat;

	test("wears its template's loadout, the season's hat in place of its own", () => {
		const worn = previewWithHat(preview, loadout, hat).wear.map(
			(item) => item.model
		);
		expect(ownHat).toBeDefined();
		expect(worn).not.toContain(ownHat);
		expect(worn).toContain("player/items/all_class/xms_santa_hat_heavy");
		expect(worn[0]).toBe(preview.wear[0]?.model);
	});

	test("without the hat it is its template's loadout", () => {
		expect(previewWithHat(preview, loadout, null)).toBe(preview);
	});

	test("the hat counts as worn only once every model of it went on", () => {
		expect(hatWorn(hat, new Set(hat.models))).toBe(true);
		expect(hatWorn(hat, new Set())).toBe(false);
	});
});
