// Every playlist on the Play screen, with the rules players see.

import { EXPEDITION_BOOSTS_LINE, EXPEDITION_LIMITS } from "./expeditions";
import { GAUNTLET_PLAYLIST } from "./gauntlet-playlist";
import { INVASION_PLAYLIST } from "./invasion-playlist";
import { byId } from "./lib/by-id";
import { OBJECTIVE_PLAYLISTS } from "./objective-playlists";
import type { PlaylistId } from "./playlist-ids";
import type { PlaylistDefinition } from "./playlist-types";

export const PLAYLISTS: readonly PlaylistDefinition[] = [
	{
		accent: "red",
		cadence: "weekly",
		cadenceLabel: "New missions every Tuesday",
		description:
			"Full MvM missions. Hold the hatch through every wave, beat the boss wave and race the clock for five stars.",
		durationLabel: "35-50 min",
		id: "missions",
		label: "Missions",
		maxPlayers: 10,
		minPlayers: 1,
		mode: "rift",
		objective: "none",
		rules: [
			"Every wave of the mission, boss wave included",
			"Stars from each wave's clear time against its par",
			"Credits are Renown XP",
		],
		slotHours: 0,
		tagline: "Five missions a week",
		versusStock: [
			"A team of 6; some weekends roll Big Squad: up to 10 mercs",
			"Your clear time earns up to five stars",
		],
		xpMultiplier: 1,
	},
	{
		accent: "blue",
		cadence: "daily",
		cadenceLabel: "New maps every day",
		description: `A public server that never ends: join any time, leave any time. Endless survival: robots come from anywhere and never stop, and you respawn where you fell. ${EXPEDITION_BOOSTS_LINE}.`,
		dropIn: true,
		durationLabel: "Drop in, drop out",
		id: "expeditions",
		label: "Expeditions",
		maxPlayers: EXPEDITION_LIMITS.maxMercs,
		minPlayers: 1,
		mode: "expedition",
		objective: "none",
		rules: [
			"Join and leave any time, up to 32 mercs",
			"Endless survival: no waves, no break, no end",
			"Respawn where you fell, not back at base",
		],
		slotHours: 0,
		tagline: "How deep can you go?",
		versusStock: [
			"No bomb, no hatch, no wave count: one wave that never stops, so there is no win, only how far you get",
			"Never lost: free-for-all PvE, and if every merc goes down the fight just goes on",
			EXPEDITION_BOOSTS_LINE,
			"Health comes back even faster after a few seconds out of combat",
			"Every few minutes a RED Teleporter opens: bank your haul as XP, or risk it for more",
			"A public server like any TF2 server: up to 32 mercs, join and leave any time, no ready check",
			"Robots spawn anywhere on the map, never in sight of a merc",
			"The robots never stop coming, and now and then one is a giant",
			"Respawn where you fell, not back at base",
			"More starting cash to upgrade with",
		],
		xpMultiplier: 1,
	},
	{
		accent: "gold",
		cadence: "slot",
		cadenceLabel: "New map every 2 hours",
		description:
			"Jump straight into the last three waves of a mission, boss included, with one random modifier. Ten minutes, all action.",
		durationLabel: "8-12 min",
		id: "blitz",
		label: "Blitz",
		maxPlayers: 6,
		minPlayers: 1,
		mode: "rift",
		objective: "none",
		rules: [
			"Starts at the final three waves",
			"One random modifier",
			"Starting cash for the late waves",
		],
		slotHours: 2,
		tagline: "Quick play",
		versusStock: [
			"Skips the early waves: you start at the last three, boss included",
			"Starting cash is already in hand, so you upgrade before the first robot",
			"One modifier changes the rules, such as Low Gravity or Glass Cannon",
		],
		xpMultiplier: 1.25,
	},
	{
		accent: "green",
		cadence: "weekly",
		cadenceLabel: "New missions every Tuesday",
		description:
			"Advanced, Expert and Nightmare missions with two modifiers stacked on top, all week. The hardest thing on the board, and it pays 1.5x XP.",
		durationLabel: "40-60 min",
		id: "elite",
		label: "Elite Ops",
		maxPlayers: 10,
		minPlayers: 3,
		mode: "rift",
		objective: "none",
		rules: [
			"Advanced, Expert and Nightmare missions only",
			"Two modifiers, new every Tuesday",
			"1.5x Renown XP",
		],
		slotHours: 0,
		tagline: "For full squads",
		versusStock: [
			"Advanced, Expert and Nightmare missions only, Ghost Town included",
			"Two modifiers stacked, new every Tuesday; Hardcore turns off grave revives",
			"Big Squad every other week: up to 10 mercs instead of 6",
			"Needs at least 3 mercs and pays 1.5x XP",
		],
		xpMultiplier: 1.5,
	},
	// The order of PLAYLIST_ID_ORDER: Raid and Escort, the two made after them,
	// then Civilian and Defend the Fort.
	...OBJECTIVE_PLAYLISTS.slice(0, 2),
	INVASION_PLAYLIST,
	GAUNTLET_PLAYLIST,
	...OBJECTIVE_PLAYLISTS.slice(2),
];

export const PLAYLIST_IDS: readonly PlaylistId[] = PLAYLISTS.map(
	(playlist) => playlist.id
);

export function playlistById(id: PlaylistId): PlaylistDefinition {
	return byId(PLAYLISTS, id, "playlist");
}
