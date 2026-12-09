// How the robot file words a robot's health and each mission it walks in on
// (robot-dossier.tsx), from the roster's sightings: the health a mission
// gives it when that is not its most, and the spawns that never stop
// (unlimited Support, a support timer), which no count can give. The
// Contracts wave bar draws each robot with what this mission gives it.

import type {
	MvmRobotDefinition,
	MvmRobotKind,
	MvmRobotSighting,
} from "@renown/game-data";
import { kindOn, robotsOfMission, waveList } from "@renown/game-data";

import { formatNumber } from "./shared";

/** The Health tile: its usual health, "up to" the most when some of its
 * spawns have more (a Chief among giants of its name), else "Up to" it when
 * missions give it less. */
export function robotHealthText(robot: MvmRobotDefinition): string {
	if (robot.health <= 0) {
		return "Varies";
	}
	if (robot.maxHealth) {
		return `${formatNumber(robot.health)}, up to ${formatNumber(robot.maxHealth)}`;
	}
	const varies = robot.missions.some(
		(sighting) => sighting.health !== robot.health
	);
	return `${varies ? "Up to " : ""}${formatNumber(robot.health)}`;
}

/** "About 12, waves 2 and 6", "About 30 and endless support, wave 4",
 * "Endless support, wave 3", with ", 4,000 health" when this mission gives
 * it other than its usual, and ", up to 60,000" when one of its spawns here
 * has more. */
export function sightingText(
	robot: MvmRobotDefinition,
	sighting: MvmRobotSighting
): string {
	let how = "Endless support";
	if (sighting.count > 0) {
		const many = sighting.count > 1 ? `About ${sighting.count}` : "One";
		how = sighting.support ? `${many} and endless support` : many;
	}
	const most = sighting.maxHealth
		? `, up to ${formatNumber(sighting.maxHealth)}`
		: "";
	const health =
		sighting.health > 0 &&
		(sighting.health !== robot.health || sighting.maxHealth)
			? `, ${formatNumber(sighting.health)} health${most}`
			: "";
	return `${how}, ${waveList(sighting.waves)}${health}`;
}

/** One robot on a mission's wave bar (contracts-view-robots.tsx). */
export interface WaveBarTile {
	/** The number on the tile: what comes in a run, when more than one. */
	count: number | null;
	/** The icon this mission gives it (TF2's ClassIcon of its spawns). */
	icon: string;
	/** What it is on this mission: support when it only comes endlessly
	 * (a Mission block or unlimited Support), as TF2 draws it in the wave
	 * bar's support part. */
	kind: MvmRobotKind;
	robot: MvmRobotDefinition;
	sighting: MvmRobotSighting;
	/** Its name and sightingText, for the tile's tooltip. */
	title: string;
}

/** A mission's wave bar: its robots toughest first, the ones that only
 * come endlessly after the rest, as in TF2. */
export function waveBar(missionId: string): WaveBarTile[] {
	const tiles = robotsOfMission(missionId).map(
		({ robot, sighting }): WaveBarTile => ({
			count: sighting.count > 1 ? sighting.count : null,
			icon: sighting.icon,
			kind: sighting.count === 0 ? "support" : kindOn(robot, sighting),
			robot,
			sighting,
			title: `${robot.name} · ${sightingText(robot, sighting)}`,
		})
	);
	return [
		...tiles.filter((tile) => tile.kind !== "support"),
		...tiles.filter((tile) => tile.kind === "support"),
	];
}
