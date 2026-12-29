// What the workshop's editor does to a mission. Every change gives a new
// mission that the API will take: numbers that depend on each other stay in
// step, and an entrance another robot cannot use goes back to the usual one.
// No markup, so it is tested without a browser.

import {
	newPlayerMissionSquad,
	PLAYER_MISSION_LIMITS,
	PLAYER_MISSION_TANK,
	type PlayerMission,
	type PlayerMissionSquad,
	type PlayerMissionWave,
	playerMissionEntrances,
	playerMissionRobot,
} from "@renown/game-data";

const LIMITS = PLAYER_MISSION_LIMITS;
/** What a new wave pays when there is none before it. */
const FIRST_WAVE_CREDITS = 400;

function swapped<T>(list: readonly T[], from: number, to: number): T[] {
	const next = [...list];
	const [moved] = next.splice(from, 1);
	if (moved !== undefined) {
		next.splice(to, 0, moved);
	}
	return next;
}

/** The mission with one wave changed. */
export function changeWave(
	mission: PlayerMission,
	at: number,
	change: (wave: PlayerMissionWave) => PlayerMissionWave
): PlayerMission {
	return {
		...mission,
		waves: mission.waves.map((wave, index) =>
			index === at ? change(wave) : wave
		),
	};
}

/** One more wave at the end: empty, and paying what the last one pays. */
export function addWave(mission: PlayerMission): PlayerMission {
	if (mission.waves.length >= LIMITS.waves) {
		return mission;
	}
	const currency = mission.waves.at(-1)?.currency ?? FIRST_WAVE_CREDITS;
	return { ...mission, waves: [...mission.waves, { currency, squads: [] }] };
}

/** The wave once more, right after itself. */
export function copyWave(mission: PlayerMission, at: number): PlayerMission {
	const wave = mission.waves[at];
	return wave && mission.waves.length < LIMITS.waves
		? { ...mission, waves: mission.waves.toSpliced(at + 1, 0, wave) }
		: mission;
}

export function removeWave(mission: PlayerMission, at: number): PlayerMission {
	return { ...mission, waves: mission.waves.toSpliced(at, 1) };
}

/** Moves a wave one place; past an end nothing changes. */
export function moveWave(
	mission: PlayerMission,
	at: number,
	by: -1 | 1
): PlayerMission {
	return mission.waves[at + by]
		? { ...mission, waves: swapped(mission.waves, at, at + by) }
		: mission;
}

/** The wave with one squad changed, its numbers still in step: no more walk
 * in together than may be on the map. */
export function changeSquad(
	wave: PlayerMissionWave,
	at: number,
	change: Partial<PlayerMissionSquad>
): PlayerMissionWave {
	return {
		...wave,
		squads: wave.squads.map((squad, index) => {
			if (index !== at) {
				return squad;
			}
			const next = { ...squad, ...change };
			// The number just typed wins over the other one.
			return change.batch !== undefined && change.atOnce === undefined
				? { ...next, atOnce: Math.max(next.atOnce, next.batch) }
				: { ...next, batch: Math.min(next.batch, next.atOnce) };
		}),
	};
}

/** Another robot in the squad's place. Its numbers stay when the two come in
 * the same way; a giant for a dozen Scouts comes alone. */
export function swapRobot(
	squad: PlayerMissionSquad,
	robot: string,
	map: string
): PlayerMissionSquad {
	const fresh = newPlayerMissionSquad(robot);
	const alike =
		(robot === PLAYER_MISSION_TANK) === (squad.robot === PLAYER_MISSION_TANK) &&
		playerMissionRobot(robot)?.giant === playerMissionRobot(squad.robot)?.giant;
	const where = playerMissionEntrances(map, robot).some(
		({ id }) => id === squad.where
	)
		? squad.where
		: null;
	return alike
		? { ...squad, robot, where }
		: { ...fresh, afterLast: squad.afterLast, wait: squad.wait, where };
}

export function addSquad(
	wave: PlayerMissionWave,
	robot: string
): PlayerMissionWave {
	return wave.squads.length < LIMITS.squads
		? { ...wave, squads: [...wave.squads, newPlayerMissionSquad(robot)] }
		: wave;
}

export function copySquad(
	wave: PlayerMissionWave,
	at: number
): PlayerMissionWave {
	const squad = wave.squads[at];
	return squad && wave.squads.length < LIMITS.squads
		? { ...wave, squads: wave.squads.toSpliced(at + 1, 0, squad) }
		: wave;
}

export function removeSquad(
	wave: PlayerMissionWave,
	at: number
): PlayerMissionWave {
	return { ...wave, squads: wave.squads.toSpliced(at, 1) };
}

export function moveSquad(
	wave: PlayerMissionWave,
	at: number,
	by: -1 | 1
): PlayerMissionWave {
	return wave.squads[at + by]
		? { ...wave, squads: swapped(wave.squads, at, at + by) }
		: wave;
}
