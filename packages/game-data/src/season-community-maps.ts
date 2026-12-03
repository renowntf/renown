// Community maps that join the pool with a season (owner, 30 Nov 2026), so
// every season brings maps the players have not worn out. A lineup names a
// season and some Steam Workshop maps of the catalog (workshop.ts). From the
// day that season starts, the maps and all their catalog missions are in the
// rotation on top of Admin's own lists, and they stay in later seasons. Admin
// can still switch a map or a mission off (disabledMapIds, disabledMissionIds).
// A later season adds one line to SEASON_MAP_LINEUPS; nothing else changes.

import type { SeasonConfig } from "./season-config";
import { WORKSHOP_MISSIONS, withWorkshopContracts } from "./workshop";

export interface SeasonMapLineup {
	/** Workshop map ids (WORKSHOP_MAPS). */
	mapIds: readonly string[];
	/** The season number the maps arrive with. */
	season: number;
}

export const SEASON_MAP_LINEUPS: readonly SeasonMapLineup[] = [
	{
		mapIds: [
			"mvm_coastrock_rc3",
			"mvm_waterfront_rc4",
			"mvm_meltdown_rc7",
			"mvm_area_52_rc4",
			"mvm_underworld_rc3",
			"mvm_spacepost_rc1b",
		],
		season: 1,
	},
];

/** The fields of the season in force (resolveSeason) the rule reads. */
export type SeasonInForce = Pick<SeasonConfig, "number" | "startDate">;

/**
 * Admin's map and mission pool. Absent disabled lists mean none. A config
 * with contracts gets one for every Workshop mission in the pool
 * (withWorkshopContracts).
 */
export interface MapPoolConfig {
	contracts?: readonly { id?: string }[];
	disabledMapIds?: readonly string[];
	disabledMissionIds?: readonly string[];
	enabledMapIds: readonly string[];
	enabledMissionIds: readonly string[];
}

/**
 * Whether a lineup's maps are in the pool at `now`. The season in force must
 * be the lineup's season or a later one, and `now` must be on or after its
 * start date: before its start the schedule answers with the saved season,
 * so its number alone is not enough.
 */
export function isSeasonLineupOn(
	lineup: SeasonMapLineup,
	season: SeasonInForce,
	now: Date
): boolean {
	const startMs = Date.parse(`${season.startDate}T00:00:00.000Z`);
	return (
		season.number >= lineup.season &&
		Number.isFinite(startMs) &&
		now.getTime() >= startMs
	);
}

/** The lineup that brings a map, or undefined for any other map. */
export function seasonLineupOfMap(mapId: string): SeasonMapLineup | undefined {
	return SEASON_MAP_LINEUPS.find((lineup) => lineup.mapIds.includes(mapId));
}

export interface SeasonMapStatus {
	/** True during the lineup's own season, once it is on. */
	isNew: boolean;
	lineup: SeasonMapLineup;
	on: boolean;
	/** The day the maps arrive, while they wait for their season; else null. */
	startsOn: string | null;
}

/** Where a lineup map stands at `now`, or undefined for any other map. */
export function seasonMapStatus(
	mapId: string,
	season: SeasonInForce,
	now: Date
): SeasonMapStatus | undefined {
	const lineup = seasonLineupOfMap(mapId);
	if (!lineup) {
		return undefined;
	}
	const on = isSeasonLineupOn(lineup, season, now);
	return {
		isNew: on && season.number === lineup.season,
		lineup,
		on,
		startsOn: !on && season.number === lineup.season ? season.startDate : null,
	};
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
	return a.length === b.length && a.every((value, index) => value === b[index]);
}

/**
 * The pool with every lineup that is on at `now`: its maps and all their
 * catalog missions join Admin's lists with their contracts, and whatever
 * Admin switched off stays off. Safe to run on a pool it already ran on, so a
 * stored config with explicit lists from before the season gets the maps too.
 */
export function withSeasonCommunityMaps<Config extends MapPoolConfig>(
	config: Config,
	season: SeasonInForce,
	now: Date
): Config {
	const disabledMaps = new Set(config.disabledMapIds ?? []);
	const disabledMissions = new Set(config.disabledMissionIds ?? []);
	const lineupMaps = new Set(
		SEASON_MAP_LINEUPS.filter((lineup) =>
			isSeasonLineupOn(lineup, season, now)
		).flatMap((lineup) => lineup.mapIds)
	);
	const lineupMissions = WORKSHOP_MISSIONS.filter(
		(mission) =>
			lineupMaps.has(mission.mapId) && !disabledMaps.has(mission.mapId)
	).map((mission) => mission.popfile);
	const enabledMapIds = [
		...new Set([...config.enabledMapIds, ...lineupMaps]),
	].filter((id) => !disabledMaps.has(id));
	const enabledMissionIds = [
		...new Set([...config.enabledMissionIds, ...lineupMissions]),
	].filter((id) => !disabledMissions.has(id));
	if (
		sameList(enabledMapIds, config.enabledMapIds) &&
		sameList(enabledMissionIds, config.enabledMissionIds)
	) {
		return config;
	}
	const contracts =
		config.contracts &&
		withWorkshopContracts(config.contracts, enabledMapIds, enabledMissionIds);
	// The contracts keep their type: a mission contract is a valid one.
	return {
		...config,
		...(contracts ? { contracts } : {}),
		enabledMapIds,
		enabledMissionIds,
	} as Config;
}

/**
 * Whether a Workshop map is ticked in Admin: a lineup map unless Admin
 * switched it off (it joins the pool with its season), any other map when it
 * is enabled.
 */
export function adminWorkshopMapOn(
	config: MapPoolConfig,
	mapId: string
): boolean {
	return seasonLineupOfMap(mapId)
		? !(config.disabledMapIds ?? []).includes(mapId)
		: config.enabledMapIds.includes(mapId);
}

/** Whether a Workshop mission is ticked in Admin, by the same rule. */
export function adminWorkshopMissionOn(
	config: MapPoolConfig,
	mission: { mapId: string; popfile: string }
): boolean {
	return seasonLineupOfMap(mission.mapId)
		? !(config.disabledMissionIds ?? []).includes(mission.popfile)
		: config.enabledMissionIds.includes(mission.popfile);
}

function withValue(
	values: readonly string[] | undefined,
	value: string,
	on: boolean
): string[] {
	const rest = (values ?? []).filter((entry) => entry !== value);
	return on ? [...rest, value] : rest;
}

/**
 * Admin's pool with a Workshop map switched on or off. Off takes it and its
 * missions out of the enabled lists, and a lineup map also goes on the
 * disabled list so its season does not bring it back. On clears that: a
 * lineup map then comes with its season, any other map is enabled with all
 * its missions.
 */
export function withAdminWorkshopMap<Config extends MapPoolConfig>(
	config: Config,
	mapId: string,
	on: boolean
): Config {
	const lineup = Boolean(seasonLineupOfMap(mapId));
	const popfiles = WORKSHOP_MISSIONS.filter(
		(mission) => mission.mapId === mapId
	).map((mission) => mission.popfile);
	const missions = config.enabledMissionIds.filter(
		(id) => !popfiles.includes(id)
	);
	if (on && lineup) {
		return {
			...config,
			disabledMapIds: withValue(config.disabledMapIds, mapId, false),
		};
	}
	return {
		...config,
		disabledMapIds: withValue(config.disabledMapIds, mapId, lineup),
		enabledMapIds: withValue(config.enabledMapIds, mapId, on),
		enabledMissionIds: on ? [...missions, ...popfiles] : missions,
	};
}

/** Admin's pool with one Workshop mission switched on or off, by the same rule. */
export function withAdminWorkshopMission<Config extends MapPoolConfig>(
	config: Config,
	mission: { mapId: string; popfile: string },
	on: boolean
): Config {
	const lineup = Boolean(seasonLineupOfMap(mission.mapId));
	return {
		...config,
		disabledMissionIds: withValue(
			config.disabledMissionIds,
			mission.popfile,
			lineup && !on
		),
		enabledMissionIds:
			on && lineup
				? config.enabledMissionIds
				: withValue(config.enabledMissionIds, mission.popfile, on),
	};
}
