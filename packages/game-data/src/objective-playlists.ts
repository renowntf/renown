// Raid, Escort, Civilian and Defend the Fort: daily playlists on robots that
// never stop coming (the Expedition rules underneath) that each add one timed
// team objective. Raid captures 5 control points in order and Escort walks
// the Civilian through 3 drop points, both in 10 minutes. Civilian keeps
// three Engineers alive and Defend the Fort one fort standing for 8 minutes.
// index.ts builds their windows with the rules here: the definitions, the
// stock maps of the day, the modifiers by day and the entry subtitles.
//
// This file imports only types from index.ts, so index.ts can build on it.
// Keep this file the same in both worktrees.

import {
	BOT_MULTIPLIER_FAMILY,
	type BotMultiplierPlaylist,
	offeredPoolEntries,
} from "./bot-multiplier";
import type {
	ModifierDefinition,
	ModifierId,
	PlaylistDefinition,
} from "./playlist-types";
import { type MvmMissionDefinition, MVM_MISSIONS } from "./mvm-missions";
import type { PlaylistId, PlaylistObjective } from "./playlist-ids";
import { chooseWith, seededRandom, shuffleWith } from "./lib/seeded";

export type ObjectivePlaylistId = "raid" | "escort" | "civilian" | "fort";

/** Control points a Raid plans, and legs an Escort walks. */
export const RAID_POINTS = 5;
export const ESCORT_LEGS = 3;
/** Engineers a Civilian run keeps alive (renown_civilian_engineers). */
export const CIVILIAN_ENGINEERS = 3;
/** Minutes on the clock of a Civilian run and of a Defend the Fort run
 * (renown_civilian_seconds, renown_fort_seconds). */
export const HOLD_OUT_MINUTES = 8;
/** Maps the window of an objective playlist runs each day. */
export const OBJECTIVE_DAILY_MAPS = 2;

export const NO_RESPAWN_MODIFIER: ModifierDefinition = {
	description:
		"Downed mercs never respawn. Only a grave revive brings them back. If every merc is down, the robots take the wave and it starts again.",
	id: "no_respawn",
	label: "No Respawns",
	short: "Revives only",
};

const ENDLESS_RULES =
	"Robots never stop coming, and every merc has the Expedition boosts: endless ammo, constant regen, faster attacks and reloads, more health";
const NO_RESPAWN_LINE =
	"No Respawns every other day: only a grave revive brings a merc back";
const BIG_SQUAD_LINE =
	"Big Squad every other day: up to 10 mercs on the team, not 6";

/**
 * The four playlists. `versusStock` is what the site shows next to stock MvM;
 * the site's PlaylistDefinition carries it.
 */
export const OBJECTIVE_PLAYLISTS: readonly (PlaylistDefinition & {
	versusStock: readonly string[];
})[] = [
	{
		accent: "orange",
		cadence: "daily",
		cadenceLabel: "New maps every day",
		description:
			"Control points rise across the map one at a time. Capture all five in order before the 10 minute clock runs out, while the robots never stop coming.",
		durationLabel: "10 min",
		id: "raid",
		label: "Raid",
		maxPlayers: 10,
		minPlayers: 1,
		mode: "expedition",
		objective: "raid",
		rules: [
			"Capture 5 control points in order",
			"10 minutes on the clock",
			"Robots never stop coming",
		],
		slotHours: 0,
		tagline: "Take every point before time runs out",
		versusStock: [
			"No bomb and no hatch: you attack, capturing 5 control points in order",
			"A 10 minute clock for the clear bonus. Run out and a new raid starts next wave: the run is never lost",
			ENDLESS_RULES,
			NO_RESPAWN_LINE,
			BIG_SQUAD_LINE,
		],
		xpMultiplier: 1.25,
	},
	{
		accent: "purple",
		cadence: "daily",
		cadenceLabel: "New maps every day",
		description:
			"Walk the Civilian through three drop points before the 10 minute clock runs out. He can't die, but the robots knock him down, and only mercs at his side get him back up.",
		durationLabel: "10 min",
		id: "escort",
		label: "Escort",
		maxPlayers: 10,
		minPlayers: 1,
		mode: "expedition",
		objective: "escort",
		rules: [
			"Walk the Civilian through 3 drop points",
			"The Civilian can't die, only be knocked down",
			"10 minutes on the clock",
		],
		slotHours: 0,
		tagline: "Protect the Civilian",
		versusStock: [
			"No bomb and no hatch: you walk the Civilian through 3 drop points",
			"The Civilian can't die: robots knock him down and mercs at his side revive him",
			"A 10 minute clock for the clear bonus. Run out and a new escort starts next wave: the run is never lost",
			ENDLESS_RULES,
			NO_RESPAWN_LINE,
			BIG_SQUAD_LINE,
		],
		xpMultiplier: 1.25,
	},
	{
		accent: "gold",
		cadence: "daily",
		cadenceLabel: "New maps every day",
		description:
			"Three friendly Engineers stand at open spots on the map and the robots hunt them. Keep every one alive for 8 minutes and the run is won. Lose one and the wave starts again.",
		durationLabel: "8 min",
		id: "civilian",
		label: "Civilian",
		maxPlayers: 10,
		minPlayers: 1,
		mode: "expedition",
		objective: "civilian",
		rules: [
			`Keep ${CIVILIAN_ENGINEERS} Engineers alive`,
			`${HOLD_OUT_MINUTES} minutes on the clock`,
			"One Engineer down and the wave starts again",
		],
		slotHours: 0,
		tagline: "Keep all three Engineers alive",
		versusStock: [
			"No bomb and no hatch: the robots go for three friendly Engineers and for you",
			`An ${HOLD_OUT_MINUTES} minute clock you hold out against: every Engineer up when it ends wins the run`,
			"One Engineer down loses the wave. It starts again with all three back up",
			"The Engineers get more health for every merc on the team",
			ENDLESS_RULES,
			NO_RESPAWN_LINE,
			BIG_SQUAD_LINE,
		],
		xpMultiplier: 1.25,
	},
	{
		accent: "red",
		cadence: "daily",
		cadenceLabel: "New maps every day",
		description:
			"A fort stands near the bomb hatch and the robots come to tear it down. Keep it standing for 8 minutes and the run is won. Lose it and the wave starts again.",
		durationLabel: "8 min",
		id: "fort",
		label: "Defend the Fort",
		maxPlayers: 10,
		minPlayers: 1,
		mode: "expedition",
		objective: "fort",
		rules: [
			"Keep the fort standing",
			`${HOLD_OUT_MINUTES} minutes on the clock`,
			"Fort down and the wave starts again",
		],
		slotHours: 0,
		tagline: "Hold the line at the hatch",
		versusStock: [
			"No bomb: the robots attack a fort near the hatch, and its health is on the boss bar",
			`An ${HOLD_OUT_MINUTES} minute clock you hold out against: the fort up when it ends wins the run`,
			"Your own team can't hurt the fort",
			"The fort gets more health for every merc on the team and with modifiers that make the robots hit harder",
			ENDLESS_RULES,
			NO_RESPAWN_LINE,
			BIG_SQUAD_LINE,
		],
		xpMultiplier: 1.25,
	},
];

export function isObjectivePlaylistId(
	id: PlaylistId
): id is ObjectivePlaylistId {
	return (
		id === "raid" || id === "escort" || id === "civilian" || id === "fort"
	);
}

/** The objective a playlist runs: its own for Raid, Escort, Civilian, Defend
 * the Fort and Gauntlet, else none. Invasion is Attack on Teufort's Attack
 * side, with no objective of Renown's own (invasion-playlist.ts). */
export function playlistObjective(id: PlaylistId): PlaylistObjective {
	return isObjectivePlaylistId(id) || id === "gauntlet" ? id : "none";
}

/** "5 points · Mannworks", "3 legs · Mannworks", "3 Engineers · Mannworks",
 * "Hold 8 min · Mannworks" or "Until you fall · Mannworks"; null without an
 * objective. */
export function objectiveSubtitle(
	objective: PlaylistObjective,
	mapLabel: string
): string | null {
	if (objective === "raid") {
		return `${RAID_POINTS} points · ${mapLabel}`;
	}
	if (objective === "escort") {
		return `${ESCORT_LEGS} legs · ${mapLabel}`;
	}
	if (objective === "civilian") {
		return `${CIVILIAN_ENGINEERS} Engineers · ${mapLabel}`;
	}
	if (objective === "fort") {
		return `Hold ${HOLD_OUT_MINUTES} min · ${mapLabel}`;
	}
	if (objective === "gauntlet") {
		return `Until you fall · ${mapLabel}`;
	}
	return null;
}

/**
 * The day's modifiers: No Respawns on odd days for Raid and Defend the Fort
 * and on even days for Escort and Civilian, Big Squad on even days, and the
 * Bot Multiplier family on odd days once the game server runs it
 * (offeredPoolEntries). `day` is the window's day number
 * (lib/rotation-calendar.ts dayIndex).
 */
export function objectiveModifiers(
	id: ObjectivePlaylistId,
	day: number
): (ModifierId | typeof BOT_MULTIPLIER_FAMILY)[] {
	const odd = day % 2 === 1;
	const picked: (ModifierId | typeof BOT_MULTIPLIER_FAMILY)[] = [];
	if (id === "raid" || id === "fort" ? odd : !odd) {
		picked.push("no_respawn");
	}
	// Big Squad is a modifier, not a standing rule: even days only.
	if (!odd) {
		picked.push("big_squad");
	}
	if (odd) {
		picked.push(BOT_MULTIPLIER_FAMILY);
	}
	return offeredPoolEntries(picked);
}

/**
 * Objective playlists roll the Bot Multiplier at Expedition levels, each from
 * its own seed. Every other playlist rolls its own levels from the window key.
 */
export function botMultiplierRoll(
	id: PlaylistId,
	key: string
): { playlist: BotMultiplierPlaylist; seed: string } {
	if (isObjectivePlaylistId(id)) {
		return { playlist: "expeditions", seed: `${id}:${key}` };
	}
	// Invasion and Gauntlet roll no modifiers; their seeds are their own.
	return id === "invasion" || id === "gauntlet"
		? { playlist: "missions", seed: `${id}:${key}` }
		: { playlist: id, seed: key };
}

/** Enabled stock missions by map; every stock mission when none is on. */
function stockMissionsByMap(
	enabledMapIds: readonly string[],
	enabledMissionIds: readonly string[]
): Map<string, MvmMissionDefinition[]> {
	const maps = new Set(enabledMapIds);
	const missions = new Set(enabledMissionIds);
	const enabled = MVM_MISSIONS.filter(
		(mission) => maps.has(mission.mapId) && missions.has(mission.popfile)
	);
	const byMap = new Map<string, MvmMissionDefinition[]>();
	for (const mission of enabled.length > 0 ? enabled : MVM_MISSIONS) {
		byMap.set(mission.mapId, [...(byMap.get(mission.mapId) ?? []), mission]);
	}
	return byMap;
}

/** Up to `count` maps from the seed's order: maps not avoided first, then
 * avoided ones; a taken map only when nothing else is left. */
function pickMissions(
	seed: string,
	byMap: ReadonlyMap<string, readonly MvmMissionDefinition[]>,
	taken: ReadonlySet<string>,
	avoided: ReadonlySet<string>
): MvmMissionDefinition[] {
	const random = seededRandom(seed);
	const order = shuffleWith(random, [...byMap.keys()].sort());
	const free = order.filter((mapId) => !taken.has(mapId));
	const ranked = [
		...free.filter((mapId) => !avoided.has(mapId)),
		...free.filter((mapId) => avoided.has(mapId)),
	];
	const mapIds = (ranked.length > 0 ? ranked : order).slice(
		0,
		OBJECTIVE_DAILY_MAPS
	);
	return mapIds.map((mapId) => chooseWith(random, byMap.get(mapId) ?? []));
}

function mapIdsOf(missions: readonly MvmMissionDefinition[]): Set<string> {
	return new Set(missions.map((mission) => mission.mapId));
}

/**
 * The stock missions an objective playlist runs on a day. Each has its own
 * seed and keeps off the day's Expedition maps when it can; Escort never takes
 * a map Raid has that day, unless the pool has only one map. Civilian never
 * takes a map of either, and Defend the Fort never one of Civilian's, so the
 * two newest modes always run different maps too.
 */
export function objectiveMissions(
	id: ObjectivePlaylistId,
	day: number,
	enabled: {
		enabledMapIds: readonly string[];
		enabledMissionIds: readonly string[];
	},
	expeditionMapIds: ReadonlySet<string>
): readonly MvmMissionDefinition[] {
	const byMap = stockMissionsByMap(
		enabled.enabledMapIds,
		enabled.enabledMissionIds
	);
	const raid = pickMissions(`raid:${day}`, byMap, new Set(), expeditionMapIds);
	if (id === "raid") {
		return raid;
	}
	const raidMapIds = mapIdsOf(raid);
	const escort = pickMissions(
		`escort:${day}`,
		byMap,
		raidMapIds,
		expeditionMapIds
	);
	if (id === "escort") {
		return escort;
	}
	const civilian = pickMissions(
		`civilian:${day}`,
		byMap,
		new Set([...raidMapIds, ...mapIdsOf(escort)]),
		expeditionMapIds
	);
	return id === "civilian"
		? civilian
		: pickMissions(
				`fort:${day}`,
				byMap,
				mapIdsOf(civilian),
				expeditionMapIds
			);
}
