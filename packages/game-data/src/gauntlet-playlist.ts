// Gauntlet, part 2: the playlist, its weekly maps and its contracts. The run
// rules, perks and offer roll are in gauntlet.ts. A weekly playlist like Raid
// and Escort: 3 maps a week from the Expedition map pool, the same for every
// merc so the Gauntlet board is fair. index.ts builds its windows with the
// rules here.
//
// This file imports only types from index.ts, so index.ts can build on it.

import {
	GAUNTLET_BOSS_EVERY,
	GAUNTLET_PICK_SECONDS,
	GAUNTLET_SPARE_PARTS,
} from "./gauntlet";
import type { AdminContractDefinition } from "./contract-types";
import type { PlaylistDefinition } from "./playlist-types";
import { seededRandom, shuffleWith } from "./lib/seeded";

/** Maps a Gauntlet week runs. */
export const GAUNTLET_WEEKLY_MAPS = 3;

/**
 * The playlist. `versusStock` is what the site shows next to stock MvM; the
 * site's PlaylistDefinition carries it.
 */
export const GAUNTLET_PLAYLIST: PlaylistDefinition & {
	versusStock: readonly string[];
} = {
	accent: "haunted",
	cadence: "weekly",
	cadenceLabel: "New maps every Tuesday",
	description:
		"A roguelike run on endless robot waves. Every wave cleared, each merc picks 1 of 3 random perks for this run only. The squad shares 3 Spare Parts for its wipes, and a lost wave always starts again. Go as deep as you can.",
	durationLabel: "Until you fall",
	id: "gauntlet",
	label: "Gauntlet",
	maxPlayers: 6,
	minPlayers: 1,
	mode: "expedition",
	objective: "gauntlet",
	rules: [
		"3 random perks after every wave, pick 1",
		`${GAUNTLET_SPARE_PARTS} Spare Parts for the squad`,
		`Every ${ordinalWord(GAUNTLET_BOSS_EVERY)} wave a boss`,
	],
	slotHours: 0,
	tagline: "One run. Three spare parts. Pick your perks.",
	versusStock: [
		"No bomb and no hatch: endless waves, each one tougher than the last",
		`After every wave each merc picks 1 of 3 perks in ${GAUNTLET_PICK_SECONDS} s; perks stack and last the run`,
		"No respawns during a wave: only a grave revive brings a merc back, and everyone is back for the next wave",
		`A wipe spends 1 of the squad's ${GAUNTLET_SPARE_PARTS} Spare Parts and the wave starts again, even with none left`,
		`Every ${ordinalWord(GAUNTLET_BOSS_EVERY)} wave a Halloween boss joins, and the next offer has an Unusual perk`,
		"Play it with a party of up to 6: a merc can join any time while there is room, with catch-up perks",
	],
	xpMultiplier: 1.25,
};

function ordinalWord(value: number): string {
	const words = [
		"",
		"",
		"2nd",
		"3rd",
		"4th",
		"5th",
		"6th",
		"7th",
		"8th",
		"9th",
		"10th",
	];
	return words[value] ?? `${value}th`;
}

/**
 * The week's maps: up to 3 entries on different maps from the Expedition map
 * pool, drawn from the week's key ("week-2918"), the same for every merc.
 */
export function gauntletWeeklyPicks<T>(
	pool: readonly T[],
	mapIdOf: (entry: T) => string,
	weekKey: string
): T[] {
	const sorted = [...pool].sort((a, b) => mapIdOf(a).localeCompare(mapIdOf(b)));
	const picked: T[] = [];
	const maps = new Set<string>();
	for (const entry of shuffleWith(
		seededRandom(`gauntlet:${weekKey}`),
		sorted
	)) {
		if (picked.length >= GAUNTLET_WEEKLY_MAPS) {
			break;
		}
		if (!maps.has(mapIdOf(entry))) {
			maps.add(mapIdOf(entry));
			picked.push(entry);
		}
	}
	return picked;
}

/**
 * The events the plugin raises in Gauntlet, for each merc of the run:
 * "renown_gauntlet_wave" when the squad clears a wave (fields `wave`, the
 * wave cleared, and `boss`, "1" on a boss wave), and "renown_perk_picked"
 * when the merc takes a perk (fields `perk`, the perk id, and `quality`).
 */
export const GAUNTLET_EVENTS = {
	perkPicked: "renown_perk_picked",
	waveCleared: "renown_gauntlet_wave",
} as const;

/** The depth "Deep run" asks for. */
export const GAUNTLET_DEEP_RUN_WAVE = 15;

function gauntletContract(
	id: string,
	title: string,
	description: string,
	filters: Readonly<Record<string, string>>,
	goal: number
): AdminContractDefinition {
	return {
		actorField: "player",
		actorType: "auto",
		amountField: "",
		cadence: "loop",
		description,
		displayName: title,
		event: GAUNTLET_EVENTS.waveCleared,
		filters: { ...filters },
		goal,
		id,
		mapId: "any",
		mission: "any",
		mode: "expedition",
		progress: 0,
		reward: { badge: "", bonusXp: 0, cosmetic: "", title: "" },
		title,
	};
}

/** "Into the gauntlet" and "Deep run". */
export const GAUNTLET_CONTRACTS: readonly AdminContractDefinition[] = [
	gauntletContract(
		"gauntlet-into-the-gauntlet",
		"Into the gauntlet",
		"Clear 25 Gauntlet waves.",
		{},
		25
	),
	gauntletContract(
		"gauntlet-deep-run",
		"Deep run",
		`Clear ${GAUNTLET_DEEP_RUN_WAVE} waves in one Gauntlet run.`,
		{ wave: String(GAUNTLET_DEEP_RUN_WAVE) },
		1
	),
];
