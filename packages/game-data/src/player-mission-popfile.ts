// A mission of the Mission workshop (player-mission.ts) as a TF2 popfile, on
// the writer the Gauntlet uses. Every name in it comes from our own lists: the
// map's entrances, paths and relays, TF2's robot templates, and wave group
// names made here. The player's title and name stand only in a comment line,
// with everything taken out that could end one (popfileComment).

import { renderPopfile } from "./gauntlet-procgen-popfile";
import type {
	GauntletSpawnSpec,
	GauntletWaveSpec,
} from "./gauntlet-procgen-types";
import {
	PLAYER_MISSION_ID,
	type PlayerMission,
	type PlayerMissionSquad,
	type PlayerMissionWave,
	playerMissionMissing,
	playerMissionRoutes,
	squadEntrance,
} from "./player-mission";
import {
	PLAYER_MISSION_TANK,
	playerMissionRobot,
} from "./player-mission-robots";

const TANK_SPEED = 75;
const COMMENT_MAX = 120;

/** Text that is safe in a `//` comment: one line, no quotes or braces. */
export function popfileComment(text: string): string {
	const flat = text
		.replace(/[\p{C}\p{Zl}\p{Zp}"{}\\]/gu, " ")
		.replace(/\s+/g, " ")
		.trim();
	return Array.from(flat).slice(0, COMMENT_MAX).join("");
}

/** Letters that do not come apart into a plain one and its mark. */
const PLAIN_LETTERS: Readonly<Record<string, string>> = {
	ß: "ss",
	æ: "ae",
	đ: "d",
	ø: "o",
	ł: "l",
	œ: "oe",
};
/** How TF2 names the missions it comes with: "mvm_decoy_advanced2". */
const TF2_NAME = /^(normal|intermediate|advanced|expert)\d*$/;

/** The file's name without .pop: "mvm_decoy_two_cities". TF2 lists a map's
 * missions by the map's name at the start. A name TF2 may have itself gets
 * the mission's id, so the file never stands in for one of TF2's own. */
export function playerMissionPopfileName(
	mission: PlayerMission,
	id: string
): string {
	const slug = mission.title
		.normalize("NFKD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/[ßæđøłœ]/g, (letter) => PLAIN_LETTERS[letter] ?? letter)
		.replace(/[^a-z0-9]+/g, "_")
		.replace(/^_+|_+$/g, "")
		.slice(0, 32)
		.replace(/_+$/, "");
	const name = TF2_NAME.test(slug) ? `${slug}_${id}` : slug || id;
	return `${mission.map}_${name}`;
}

/** Whole credits per squad, by how much robot each one is; they add up to
 * the wave's credits exactly. */
export function splitWaveCurrency(wave: PlayerMissionWave): number[] {
	const weights = wave.squads.map(
		(squad) =>
			squad.count *
			(squad.tankHealth ?? playerMissionRobot(squad.robot)?.health ?? 1)
	);
	const total = weights.reduce((sum, weight) => sum + weight, 0);
	let left = wave.currency;
	let weightLeft = total;
	return weights.map((weight) => {
		const share = weightLeft > 0 ? Math.round((left * weight) / weightLeft) : 0;
		left -= share;
		weightLeft -= weight;
		return share;
	});
}

function spawnOf(
	mission: PlayerMission,
	squad: PlayerMissionSquad,
	name: string,
	above: string | undefined,
	currency: number
): GauntletSpawnSpec {
	const robot = playerMissionRobot(squad.robot);
	if (!robot) {
		throw new Error(`No robot ${squad.robot}`);
	}
	const entrance = squadEntrance(mission.map, squad);
	const tank = squad.robot === PLAYER_MISSION_TANK;
	const atOnce = Math.min(squad.atOnce, squad.count);
	return {
		cost: 0,
		count: squad.count,
		currency,
		...(tank ? { health: squad.tankHealth ?? 0 } : {}),
		kind: "common",
		maxActive: atOnce,
		name,
		...(squad.skill
			? { skill: `${squad.skill[0]?.toUpperCase()}${squad.skill.slice(1)}` }
			: {}),
		spawnCount: tank ? 1 : Math.min(squad.batch, atOnce),
		...(tank ? { tank: { path: entrance, speed: TANK_SPEED } } : {}),
		template: tank ? "Tank" : robot.template,
		waitBeforeStarting: squad.wait,
		waitBetweenSpawns: squad.gap,
		...(squad.afterLast && above ? { waitForAllDead: above } : {}),
		where: tank ? "" : entrance,
	};
}

/** The schedule under the comment lines, or null while something is missing. */
function popfileOf(mission: PlayerMission, comments: string[]): string | null {
	const routes = playerMissionRoutes(mission.map);
	if (!routes || playerMissionMissing(mission).length > 0) {
		return null;
	}
	return renderPopfile(comments, {
		routes,
		startingCurrency: mission.startingCurrency,
		support: [],
		waves: mission.waves.map((wave, index) => waveOf(mission, wave, index + 1)),
	});
}

function waveOf(
	mission: PlayerMission,
	wave: PlayerMissionWave,
	number: number
): GauntletWaveSpec {
	const credits = splitWaveCurrency(wave);
	const nameOf = (index: number) => `wave${number}_squad${index + 1}`;
	return {
		budget: 0,
		currency: wave.currency,
		halloweenBoss: false,
		spawns: wave.squads.map((squad, index) =>
			spawnOf(
				mission,
				squad,
				nameOf(index),
				index > 0 ? nameOf(index - 1) : undefined,
				credits[index] ?? 0
			)
		),
		wave: number,
	};
}

/**
 * The mission as popfile text, or null while something is missing. `mission`
 * must come from readPlayerMission. `link` is the shared page's id.
 */
export function renderPlayerMissionPopfile(
	mission: PlayerMission,
	about: { link?: string | null; maker: string }
): string | null {
	const link =
		about.link && PLAYER_MISSION_ID.test(about.link) ? about.link : null;
	return popfileOf(mission, [
		`// ${popfileComment(mission.title)}, by ${popfileComment(about.maker)}`,
		`// Made in the Mission workshop on ${link ? `renown.tf/workshop/${link}` : "renown.tf/workshop"}`,
	]);
}

/** The file as a Renown server gets it (renowntf/renown#360): the plugin's
 * first line (player_mission_pop.inc) and no other comment, so nothing the
 * maker typed is in it. Null while something is missing. `mission` must come
 * from readPlayerMission. */
export function renderPlayerMissionServerPopfile(
	mission: PlayerMission,
	id: string
): string | null {
	if (!PLAYER_MISSION_ID.test(id)) {
		return null;
	}
	return popfileOf(mission, [
		`// renown-workshop v1 ${id} ${mission.map} ${mission.waves.length}`,
	]);
}

const SERVER_NAME = /_workshop_[a-z0-9]{12}$/;

/** The mission's name on a Renown server, as the plugin writes the file. */
export function playerMissionServerName(map: string, id: string): string {
	return `${map}_workshop_${id}`;
}

/** Whether a mission name a server reports is a workshop mission: such a run
 * is worth nothing. */
export function isPlayerMissionServerName(
	name: string | null | undefined
): boolean {
	return SERVER_NAME.test(name ?? "");
}
