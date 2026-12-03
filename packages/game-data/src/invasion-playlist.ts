// Invasion: reverse MvM, the players are the robots. A weekly playlist like
// Missions: three stock Intermediate and Advanced missions a week, played on
// BLU against RED's Defender Bots. A deployed bomb wins the wave; RED
// clearing a wave loses it. index.ts builds its windows with the rules here.
//
// This file imports only types from index.ts, so index.ts can build on it.
// Keep this file the same in both worktrees.

import type { PlaylistDefinition } from "./playlist-types";
import { type MvmMissionDefinition, MVM_MISSIONS } from "./mvm-missions";
import { seededRandom, shuffleWith } from "./lib/seeded";

/** Missions an Invasion week runs. */
export const INVASION_WEEKLY_MISSIONS = 3;
/** Waves RED may hold in a row before the run is lost. */
export const INVASION_LOSS_LIMIT = 3;
/** The difficulties Invasion picks from. */
export const INVASION_DIFFICULTIES: readonly MvmMissionDefinition["difficulty"][] =
	["intermediate", "advanced"];

/**
 * The playlist. `versusStock` is what the site shows next to stock MvM; the
 * site's PlaylistDefinition carries it.
 */
export const INVASION_PLAYLIST: PlaylistDefinition & {
	versusStock: readonly string[];
} = {
	accent: "cyan",
	cadence: "weekly",
	cadenceLabel: "New missions every Tuesday",
	description:
		"Mann vs. Machine the other way round. Join the robot horde on BLU, carry the bomb to the hatch and deploy it while RED's defender bots try to stop you.",
	durationLabel: "30-45 min",
	id: "invasion",
	label: "Invasion",
	maxPlayers: 6,
	minPlayers: 1,
	mode: "rift",
	objective: "invasion",
	rules: [
		"Play the robots and deploy the bomb",
		"A deployed bomb wins the wave",
		"Augmentations at the BLU upgrade station",
	],
	slotHours: 0,
	tagline: "Play the robots. Deploy the bomb.",
	versusStock: [
		"You are on BLU as a robot, with robot looks, footsteps and voice",
		"A deployed bomb wins the wave; RED clearing it loses the wave",
		`${INVASION_LOSS_LIMIT} waves lost in a row end the run`,
		"Upgrade station in the BLU spawn, with robot augmentations",
		"RED is defender bots; the mission's own robots fight beside you",
	],
	xpMultiplier: 1.25,
};

/**
 * The week's missions: up to three Intermediate or Advanced stock missions
 * on different maps, from the enabled ones (every stock one when none of
 * those difficulties is enabled).
 */
export function invasionMissions(
	week: number,
	enabledMissionIds: readonly string[]
): readonly MvmMissionDefinition[] {
	const fits = (mission: MvmMissionDefinition) =>
		INVASION_DIFFICULTIES.includes(mission.difficulty);
	const enabled = new Set(enabledMissionIds);
	const pool = MVM_MISSIONS.filter(
		(mission) => fits(mission) && enabled.has(mission.popfile)
	);
	const usable = pool.length > 0 ? pool : MVM_MISSIONS.filter(fits);
	const random = seededRandom(`invasion:${week}`);
	const picked: MvmMissionDefinition[] = [];
	const maps = new Set<string>();
	for (const mission of shuffleWith(random, [...usable])) {
		if (picked.length >= INVASION_WEEKLY_MISSIONS) {
			break;
		}
		if (!maps.has(mission.mapId)) {
			maps.add(mission.mapId);
			picked.push(mission);
		}
	}
	return picked;
}
