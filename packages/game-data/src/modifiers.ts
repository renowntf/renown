// The modifiers a playlist window can run, and the ones held back because the
// game server does not run them.

import {
	BOT_MULTIPLIER_ON_SERVER,
	botMultiplierModifiers,
} from "./bot-multiplier";
import { byId } from "./lib/by-id";
import { NO_RESPAWN_MODIFIER } from "./objective-playlists";
import type { ModifierDefinition, ModifierId } from "./playlist-types";

export const MODIFIERS: readonly ModifierDefinition[] = [
	{
		description: "Mercs deal 50% more damage and take 50% more damage.",
		id: "glass_cannon",
		label: "Glass Cannon",
		short: "+50% damage dealt and taken",
	},
	{
		description:
			"Every robot rolls one charge higher: more Australium and Cursed robots, with more loot.",
		id: "elite_surge",
		label: "Charge Surge",
		short: "Higher charge classes, more loot",
	},
	{
		description:
			"Gravity drops to 40%. Rocket and sticky jumps go much further.",
		id: "low_gravity",
		label: "Low Gravity",
		short: "40% gravity",
	},
	{
		description:
			"No passive health regeneration. Every robot you destroy heals you for 40 health.",
		id: "bloodlust",
		label: "Bloodlust",
		short: "Kills heal, no regen",
	},
	{
		description:
			"Downed mercs cannot be revived at their grave. They respawn at the next wave.",
		id: "hardcore",
		label: "Hardcore",
		short: "No revives",
	},
	{
		description: "Renown XP from credits, kills and playtime counts twice.",
		id: "double_xp",
		label: "Double XP",
		short: "2x XP from credits",
	},
	{
		description:
			"The x10 servers' rule, MvM style: every credit pays ten times the cash at the Upgrade Station, and every weapon holds ten times the clip and ammo. Max out in two waves, against robots with 2.5 times the health that hit 25% harder. Renown XP stays the same.",
		id: "x10",
		label: "x10",
		short: "10x cash, clips and ammo",
	},
	{
		description:
			"The team holds up to 10 mercs instead of 6, so a party of 7 to 10 can queue together. Without it, every match is a stock team of 6.",
		id: "big_squad",
		label: "Big Squad",
		short: "7 to 10 mercs",
	},
	{
		description:
			"Expeditions only. Skeletons rise around the map during the run, up to 8 at a time, and a Halloween boss crashes twice as often.",
		id: "haunted",
		label: "Haunted",
		short: "Skeletons and Halloween bosses",
	},
	{
		description:
			"Expeditions only. A downed merc who respawns comes back where they fell instead of at base, with 2 seconds of cover. A pit or a spawn room sends them to base.",
		id: "field_respawn",
		label: "Field Respawn",
		short: "Respawn where you fell",
	},
	{
		description:
			"Expeditions only. Spell books turn up around the map again, a new one every 75 seconds and up to 4 at a time. Walk over one for a random spell, one cast, then your own spell is back. A purple book holds a rare spell.",
		id: "spell_drops",
		label: "Spell Drops",
		short: "Random spell books on the map",
	},
	{
		description:
			"Expeditions only. Your spell book always holds a random spell in place of your equipped one, and every cast rolls a new one 3 seconds later. Casts never run out, and robots have 20% more health. Your own spells are untouched after the run.",
		id: "wild_magic",
		label: "Wild Magic",
		short: "Endless random spells",
	},
	{
		description:
			"Every hit a merc or their Sentry Gun lands on a robot or Tank is a critical hit. Robots have twice the health.",
		id: "crits_only",
		label: "Crits Only",
		short: "Every hit is a crit",
	},
	{
		description:
			"A downed merc is back at base half a second later, all wave long. Never rolls together with Hardcore or No Respawns.",
		id: "instant_respawn",
		label: "Instant Respawn",
		short: "Back at base at once",
	},
	{
		description:
			"Thick fog over the whole map: nobody sees far, and robots only notice you up close too.",
		id: "fog",
		label: "Fog",
		short: "Short sight for everyone",
	},
	{
		description:
			"Common robots are a third bigger and mercs are a third smaller. Giants and bosses keep their size, and nobody's health changes.",
		id: "big_and_tiny",
		label: "Big and Tiny",
		short: "Big robots, tiny mercs",
	},
	{
		description:
			"The whole squad plays one class, rolled at the start of each map: Scout, Soldier, Pyro, Demoman, Heavy, Engineer or Sniper.",
		id: "class_wars",
		label: "Class Wars",
		short: "One class for the whole squad",
	},
	{
		description: "Mercs run 20% faster and reload in 40% less time.",
		id: "fast_hands",
		label: "Fast Hands",
		short: "Faster feet and reloads",
	},
	{
		description:
			"Every spawn rolls you a class and weapons for it. Your upgrades come back as credits each time.",
		id: "randomizer",
		label: "Randomizer",
		short: "New class and weapons each spawn",
	},
	{
		description:
			"Every merc carries a Grappling Hook. Hold mouse3 to fire it and be pulled along.",
		id: "grappling_hooks",
		label: "Grappling Hooks",
		short: "A Grappling Hook for everyone",
	},
	{
		description:
			"Mannpower powerups turn up around the map. Walk over one to take it, and press your drop key to pass it on.",
		id: "mannpower",
		label: "Mannpower",
		short: "Powerups around the map",
	},
	{
		description:
			"Each of your weapons gets one thing better and one thing worse, rolled again every wave.",
		id: "odd_jobs",
		label: "Odd Jobs",
		short: "Weapons change every wave",
	},
	NO_RESPAWN_MODIFIER,
	...(BOT_MULTIPLIER_ON_SERVER ? botMultiplierModifiers() : []),
];

/**
 * Modifiers the game server does not run, none today: on no list the site, the
 * API or the queue offers, and never rolled. The plugin test checks that the plugin
 * knows none of them (tools/plugin-test-fixtures.ts, held_modifiers).
 */
export const HELD_MODIFIERS: readonly ModifierDefinition[] =
	BOT_MULTIPLIER_ON_SERVER ? [] : botMultiplierModifiers();

export function isModifierId(value: unknown): value is ModifierId {
	return (
		typeof value === "string" && MODIFIERS.some((entry) => entry.id === value)
	);
}

export function modifierById(id: ModifierId): ModifierDefinition {
	return byId(MODIFIERS, id, "modifier");
}
