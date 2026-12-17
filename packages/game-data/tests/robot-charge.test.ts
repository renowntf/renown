import { describe, expect, test } from "bun:test";

import {
	BAR_EARNINGS,
	BOT_TIERS,
	MODIFIERS,
	ROBOT_CHAOS_TRAITS,
	ROBOT_CHARGE_CLASSES,
} from "../src/index";

describe("charged robots", () => {
	test("stock, Overcharged, Megacharged and Chaos, as the plugin rolls them", () => {
		expect(ROBOT_CHARGE_CLASSES.map((entry) => entry.id)).toEqual([
			"stock",
			"overcharged",
			"megacharged",
			"chaos",
		]);
		const [stock, over, mega, chaos] = ROBOT_CHARGE_CLASSES;
		expect(stock.scale).toBe(1);
		expect([over.scale, over.healthMultiplier, over.damageMultiplier]).toEqual([
			1.3, 2, 1.3,
		]);
		expect([mega.scale, mega.healthMultiplier, mega.damageMultiplier]).toEqual([
			1.65, 4.5, 1.75,
		]);
		expect(over.share + mega.share + chaos.share).toBe(100);
		expect([over.xp, mega.xp, chaos.xp]).toEqual([25, 150, 400]);
		expect([over.tokenChance, mega.tokenChance, chaos.tokenChance]).toEqual([
			40, 100, 100,
		]);
		expect(chaos.bars).toBe(2);
		expect(chaos.bars).toBe(BAR_EARNINGS.chaosCrystal);
		expect(over.bars + mega.bars).toBe(0);
	});

	test("Chaos has Megacharged stats", () => {
		const mega = ROBOT_CHARGE_CLASSES[2];
		const chaos = ROBOT_CHARGE_CLASSES[3];
		expect(chaos.scale).toBe(mega.scale);
		expect(chaos.healthMultiplier).toBe(mega.healthMultiplier);
		expect(chaos.damageMultiplier).toBe(mega.damageMultiplier);
		expect(chaos.fireRateMultiplier).toBe(mega.fireRateMultiplier);
		expect(chaos.moveMultiplier).toBe(mega.moveMultiplier);
	});

	test("eight Chaos traits, each named once", () => {
		expect(ROBOT_CHAOS_TRAITS).toHaveLength(8);
		expect(new Set(ROBOT_CHAOS_TRAITS.map((trait) => trait.id)).size).toBe(8);
	});

	test("the old grades are still known for old clients", () => {
		expect(BOT_TIERS.map((entry) => entry.id)).toContain("elite");
	});

	test("Charge Surge keeps the elite_surge id", () => {
		const surge = MODIFIERS.find((modifier) => modifier.id === "elite_surge");
		expect(surge?.label).toBe("Charge Surge");
		expect(surge?.description).toBe(
			"Rare robots roll one charge higher: more Megacharged and Chaos robots, with more loot."
		);
	});
});
