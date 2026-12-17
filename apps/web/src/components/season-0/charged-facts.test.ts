// The season page's charged robots say what the game rolls: the three
// charges in order, their real names, sizes and bounties, and all eight
// Chaos traits.

import { expect, test } from "bun:test";

import { ROBOT_CHAOS_TRAITS } from "@renown/game-data";

import { CHAOS_TRAITS, CHARGED_TIERS } from "./charged-facts";

test("Overcharged, Megacharged and Chaos, in that order", () => {
	expect(CHARGED_TIERS.map((tier) => tier.name)).toEqual([
		"Overcharged",
		"Megacharged",
		"Chaos",
	]);
});

test("each charge's stats and bounty come from the game's table", () => {
	const [over, mega, chaos] = CHARGED_TIERS;
	expect(over?.stats).toEqual([
		"1.3x size",
		"2x health",
		"1.3x damage",
		"Fires 10% faster",
	]);
	expect(over?.reward).toBe("25 XP and a Mercenary token 40% of the time");
	expect(over?.share).toBe("85% of charged robots");
	expect(mega?.stats).toContain("Moves 15% faster");
	expect(mega?.reward).toBe("150 XP and a Commando token every time");
	expect(chaos?.reward).toBe(
		"400 XP, two Elite tokens and a crystal of 2 Australium bars"
	);
	expect(chaos?.share).toBe("3% of charged robots");
});

test("every Chaos trait is listed", () => {
	expect(CHAOS_TRAITS).toHaveLength(ROBOT_CHAOS_TRAITS.length);
	expect(CHAOS_TRAITS.map((trait) => trait.name)).toContain("Volatile");
});
