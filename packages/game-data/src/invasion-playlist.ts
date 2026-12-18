// Invasion: Attack on Teufort's Attack side (#268). The mercs play BLU on a
// normal TF2 map and attack its own objective (the points, the cart, the hill
// or the intelligence) while the mission's robots defend RED. A wave is won by
// completing the objective or destroying every robot of it, and lost when the
// map's clock runs out. A daily playlist like Expeditions: three Attack
// missions a day on different maps. index.ts builds its windows with the
// rules here.
//
// This file imports only types from index.ts, so index.ts can build on it.
// Keep this file the same in both worktrees.

import { ATTACK_ROUTES, type AotRouteDefinition } from "./aot-routes";
import { seededRandom, shuffleWith } from "./lib/seeded";
import type { PlaylistDefinition } from "./playlist-types";

/** Missions an Invasion day runs. */
export const INVASION_DAILY_MISSIONS = 3;

/**
 * The playlist. `versusStock` is what the site shows next to stock MvM; the
 * site's PlaylistDefinition carries it.
 */
export const INVASION_PLAYLIST: PlaylistDefinition & {
	versusStock: readonly string[];
} = {
	accent: "cyan",
	cadence: "daily",
	cadenceLabel: "New missions every day",
	description:
		"Attack on Teufort from BLU's side. Your squad attacks a normal TF2 map's own objective, the points, the cart, the hill or the intelligence, while the mission's robots defend RED.",
	durationLabel: "30-45 min",
	id: "invasion",
	label: "Invasion",
	maxPlayers: 6,
	minPlayers: 1,
	mode: "rift",
	objective: "none",
	rules: [
		"Play BLU and take the map's objective",
		"Complete it or destroy every robot to win the wave",
		"Robots, credits and XP pay as in a Defend mission",
	],
	slotHours: 0,
	tagline: "Play BLU. Take the map from the robots.",
	versusStock: [
		"A normal TF2 map that Attack on Teufort turns into a robot mission",
		"You attack on BLU from BLU's base; the wave's robots defend RED's",
		"The map's own objective: control points, a payload cart, the hill or the intelligence",
		"The map's clock gives each wave its time; when it runs out the wave is lost",
		"On payload maps the wave's Tank drives for you",
	],
	xpMultiplier: 1.25,
};

/**
 * The day's missions: up to three Attack routes on different maps, from the
 * Attack routes among `routes` (every Attack route when there is none).
 */
export function invasionRoutes(
	day: number,
	routes: readonly AotRouteDefinition[]
): readonly AotRouteDefinition[] {
	const attack = routes.filter((route) => route.side === "attack");
	const usable = attack.length > 0 ? attack : ATTACK_ROUTES;
	const random = seededRandom(`invasion:${day}`);
	const picked: AotRouteDefinition[] = [];
	const maps = new Set<string>();
	for (const route of shuffleWith(random, [...usable])) {
		if (picked.length >= INVASION_DAILY_MISSIONS) {
			break;
		}
		if (!maps.has(route.mapId)) {
			maps.add(route.mapId);
			picked.push(route);
		}
	}
	return picked;
}
