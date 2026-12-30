// What the workshop's editor does to a mission. Every change gives a new
// mission that the API will take: numbers that depend on each other stay in
// step, and an entrance another robot cannot use goes back to the usual one.
// No markup, so it is tested without a browser.

import {
	newPlayerMissionSquad,
	movePlayerMission,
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

/** The squad on this map: an entrance the map does not have is the usual. */
function onMap(squad: PlayerMissionSquad, map: string): PlayerMissionSquad {
	return playerMissionEntrances(map, squad.robot).some(
		({ id }) => id === squad.where
	)
		? squad
		: { ...squad, where: null };
}

const pickedEntrances = ({ waves }: PlayerMission) =>
	waves.flatMap(({ squads }) => squads).filter(({ where }) => where !== null)
		.length;

/** How many squads lose the entrance picked for them on another map. */
export function entrancesLost(mission: PlayerMission, map: string): number {
	return (
		pickedEntrances(mission) - pickedEntrances(movePlayerMission(mission, map))
	);
}

/** Back on the map it had in `before`, with the entrances picked there.
 * Whatever else was changed since stays. */
export function putMap(
	mission: PlayerMission,
	before: PlayerMission
): PlayerMission {
	const back = movePlayerMission(mission, before.map);
	return {
		...back,
		waves: back.waves.map((wave, at) => ({
			...wave,
			squads: wave.squads.map((squad, index) => {
				const old = before.waves[at]?.squads[index];
				return squad.where === null && old?.robot === squad.robot
					? { ...squad, where: old.where }
					: squad;
			}),
		})),
	};
}

/** Puts a removed wave back at its place; unchanged when there is no room. */
export function putWave(
	mission: PlayerMission,
	at: number,
	wave: PlayerMissionWave
): PlayerMission {
	if (mission.waves.length >= LIMITS.waves) {
		return mission;
	}
	const squads = wave.squads.map((squad) => onMap(squad, mission.map));
	return {
		...mission,
		waves: mission.waves.toSpliced(at, 0, { ...wave, squads }),
	};
}

/** Puts a removed squad back at its place in the wave it left. That wave may
 * have moved since; unchanged when it is gone or full. */
export function putSquad(
	mission: PlayerMission,
	left: { at: number; wave: PlayerMissionWave; waves: number },
	at: number,
	squad: PlayerMissionSquad
): PlayerMission {
	const moved = mission.waves.indexOf(left.wave);
	const same = mission.waves.length === left.waves ? left.at : -1;
	const waveAt = moved < 0 ? same : moved;
	const wave = mission.waves[waveAt];
	return wave && wave.squads.length < LIMITS.squads
		? changeWave(mission, waveAt, () => ({
				...wave,
				squads: wave.squads.toSpliced(at, 0, onMap(squad, mission.map)),
			}))
		: mission;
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

/** A typed number inside its bounds, and the bound it was put back to. An
 * emptied box (NaN) is the number it had `before`, not the last digit that
 * went. */
export function typedNumber(
	typed: number,
	{ max, min }: { max: number; min: number },
	before = min
): { bound: string | null; value: number } {
	if (Number.isNaN(typed)) {
		return { bound: null, value: before };
	}
	const value = Math.min(max, Math.max(min, Math.round(typed)));
	const words = value === max ? "at most" : "at least";
	return {
		bound:
			value === Math.round(typed)
				? null
				: `${value.toLocaleString("en-US")} ${words}`,
		value,
	};
}

/** The two numbers of a squad that depend on each other. */
type Together = Pick<PlayerMissionSquad, "atOnce" | "batch">;

/** Both numbers after one was typed: no more walk in together than may be on
 * the map, and the number just typed wins. While somebody types, `before` is
 * what both were when they began, so the "1" of a "12" does not pull the
 * other one down for good. */
export function typedTogether(
	before: Together,
	typed: Partial<Together>
): Together {
	const { atOnce, batch } = { ...before, ...typed };
	return typed.batch === undefined
		? { atOnce, batch: Math.min(batch, atOnce) }
		: { atOnce: Math.max(atOnce, batch), batch };
}

/** The wave with one squad changed, its numbers still in step. */
export function changeSquad(
	wave: PlayerMissionWave,
	at: number,
	change: Partial<PlayerMissionSquad>
): PlayerMissionWave {
	return {
		...wave,
		squads: wave.squads.map((squad, index) =>
			index === at
				? { ...squad, ...change, ...typedTogether(squad, change) }
				: squad
		),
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
