// Bot Multiplier: the "2x Bots" to "10x Bots" modifiers. The game server
// rewrites the mission's popfile when it loads: every WaveSpawn sends N times
// the robots, up to N times as many on the field at once (cut to the robot
// cap), and waves pay more cash. Tanks, bosses (UseBossHealthBar) and Mission
// support (Sniper, Spy, Engineer, Sentry Buster) are not multiplied.
//
// The playlist pools hold ONE family entry (BOT_MULTIPLIER_FAMILY). When the
// family is picked, the level comes from the window's seed, weighted to the
// low end, and steps down per mission until its biggest wave fits
// (fitBotMultiplier). The API, the site and the plugin all read the level
// from here, so the site shows the level the server runs. The family is held
// back while BOT_MULTIPLIER_ON_SERVER is false.

import { MVM_WAVE_COUNTS } from "./mvm-waves.generated";
import { seededRandom } from "./lib/seeded";

/** The one entry the playlist pools hold for the whole family. */
export const BOT_MULTIPLIER_FAMILY = "bot_multiplier";

/**
 * Whether the game server runs the family. The plugin has no popfile rewrite,
 * so a "3x Bots" window would play a stock mission. While this is false the
 * pools and the Raid and Escort weeks skip the family (offeredPoolEntries), no
 * window rolls a level (botMultiplierLevelsFor), MODIFIERS leaves the nine out
 * (HELD_MODIFIERS lists them) and the admin and public tunables leave the
 * botMultiplier section out (OFFERED_TUNABLE_SECTIONS). The plugin test checks
 * that the plugin knows none of the held ids (tests_playlists.inc).
 */
export const BOT_MULTIPLIER_ON_SERVER: boolean = false;

/** A pool or a week's list without the family while the server lacks it. */
export function offeredPoolEntries<T extends string>(
	entries: readonly T[]
): T[] {
	return entries.filter(
		(entry) => BOT_MULTIPLIER_ON_SERVER || entry !== BOT_MULTIPLIER_FAMILY
	);
}

/** The nine levels and how the text says each one. */
const LEVEL_WORDS = {
	2: "twice",
	3: "three times",
	4: "four times",
	5: "five times",
	6: "six times",
	7: "seven times",
	8: "eight times",
	9: "nine times",
	10: "ten times",
} as const;

export type BotMultiplierLevel = keyof typeof LEVEL_WORDS;
export type BotMultiplierId = `bots_${BotMultiplierLevel}x`;

export const BOT_MULTIPLIER_LEVELS: readonly BotMultiplierLevel[] = Object.keys(
	LEVEL_WORDS
)
	.map(Number)
	.sort((a, b) => a - b) as BotMultiplierLevel[];

/** Levels from here up need a window with Big Squad (7 to 10 mercs). */
export const BOT_MULTIPLIER_BIG_SQUAD_FROM = 6;

/**
 * TF2 sends the wave's enemy count in 16 unsigned bits and each wave icon's
 * count in 16 signed bits (tf_objective_resource.cpp, m_nMannVsMachine
 * WaveEnemyCount and WaveClassCounts). A wave under the signed limit fits
 * both, since one icon never counts more than the whole wave.
 */
export const HUD_WAVE_ROBOTS_MAX = 32_767;

export type BotMultiplierPlaylist =
	| "blitz"
	| "elite"
	| "expeditions"
	| "missions";

/** The admin's numbers for the family (tunables section `botMultiplier`). */
export interface BotMultiplierSettings {
	blitzLevels: readonly number[];
	/** Cash per extra level: 2x pays 1 + slope, 3x pays 1 + 2 x slope. */
	cashSlope: number;
	eliteBigSquadLevels: readonly number[];
	eliteLevels: readonly number[];
	enabled: boolean;
	expeditionsLevels: readonly number[];
	/** A level that makes one wave bigger than this steps down. */
	maxRobotsPerWave: number;
	missionsLevels: readonly number[];
	/** Most robots alive at once; 0 lets the server use its own cap. */
	robotCap: number;
	/** Tank health grows with the cash factor. */
	tankHealth: boolean;
}

export const DEFAULT_BOT_MULTIPLIER: BotMultiplierSettings = {
	blitzLevels: [2, 3],
	cashSlope: 0.5,
	eliteBigSquadLevels: [6, 7, 8, 9, 10],
	eliteLevels: [3, 4, 5],
	enabled: true,
	expeditionsLevels: [2, 3],
	maxRobotsPerWave: 2500,
	missionsLevels: [2, 3],
	robotCap: 0,
	tankHealth: true,
};

/** The defaults with the admin's overrides laid over them. */
export function botMultiplierSettings(
	overrides?: Partial<BotMultiplierSettings> | null
): BotMultiplierSettings {
	return { ...DEFAULT_BOT_MULTIPLIER, ...(overrides ?? {}) };
}

export function isBotMultiplierLevel(
	value: unknown
): value is BotMultiplierLevel {
	return (
		typeof value === "number" &&
		(BOT_MULTIPLIER_LEVELS as readonly number[]).includes(value)
	);
}

export function botMultiplierId(level: BotMultiplierLevel): BotMultiplierId {
	return `bots_${level}x`;
}

/** The level of a modifier id, or null when it is not a Bot Multiplier. */
export function botMultiplierLevel(id: unknown): BotMultiplierLevel | null {
	const match = typeof id === "string" ? /^bots_(\d+)x$/.exec(id) : null;
	const level = match ? Number(match[1]) : Number.NaN;
	return isBotMultiplierLevel(level) ? level : null;
}

export function isBotMultiplierId(id: unknown): id is BotMultiplierId {
	return botMultiplierLevel(id) !== null;
}

/** Cash per wave: 1 + (N - 1) x slope. 2x pays 1.5x, 10x pays 5.5x. */
export function botCashFactor(
	level: number,
	slope: number = DEFAULT_BOT_MULTIPLIER.cashSlope
): number {
	return Math.round((1 + (level - 1) * slope) * 1000) / 1000;
}

/** Per-robot Renown XP under N x Bots: a wave pays about cashFactor times
 * its usual XP, never N times. */
export function botXpScale(
	level: number,
	slope: number = DEFAULT_BOT_MULTIPLIER.cashSlope
): number {
	return level > 1 ? botCashFactor(level, slope) / level : 1;
}

/** "1.5x", "2x". */
export function formatBotFactor(value: number): string {
	return `${Number.isInteger(value) ? value : Number(value.toFixed(2))}x`;
}

function capitalized(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The words for one level, as the modifier list, the chat and the site
 * show them. */
export function botMultiplierText(
	level: BotMultiplierLevel,
	slope: number = DEFAULT_BOT_MULTIPLIER.cashSlope
) {
	const cash = formatBotFactor(botCashFactor(level, slope));
	const words = LEVEL_WORDS[level];
	const label = `${level}x Bots`;
	return {
		description: `This mission spawns ${level}x the robots, with up to ${level}x as many on the field at once. Waves pay ${cash} cash. Tanks and bosses are not multiplied.`,
		id: botMultiplierId(level),
		label,
		notice: `${label}: ${words} the robots this mission. Waves pay ${cash} cash.`,
		short: `${capitalized(words)} the robots.`,
	};
}

/** The nine modifier definitions, made from the one table above. */
export function botMultiplierModifiers(): {
	description: string;
	id: BotMultiplierId;
	label: string;
	short: string;
}[] {
	return BOT_MULTIPLIER_LEVELS.map((level) => {
		const { description, id, label, short } = botMultiplierText(level);
		return { description, id, label, short };
	});
}

/** The levels a playlist window may roll. 6x and up need Big Squad. None
 * while the game server does not run the family. */
export function botMultiplierLevelsFor(
	playlist: BotMultiplierPlaylist,
	bigSquad: boolean,
	settings: BotMultiplierSettings = DEFAULT_BOT_MULTIPLIER
): BotMultiplierLevel[] {
	if (!BOT_MULTIPLIER_ON_SERVER || !settings.enabled) {
		return [];
	}
	const listed = [
		...settings[`${playlist}Levels`],
		...(playlist === "elite" && bigSquad ? settings.eliteBigSquadLevels : []),
	];
	return [...new Set(listed)]
		.filter(isBotMultiplierLevel)
		.filter((level) => bigSquad || level < BOT_MULTIPLIER_BIG_SQUAD_FROM)
		.sort((a, b) => a - b);
}

/** One level from the list, weighted to the low end: the lowest has the most
 * weight, the highest weight 1. Null for an empty list. */
export function rollBotMultiplierLevel(
	levels: readonly BotMultiplierLevel[],
	seed: string
): BotMultiplierLevel | null {
	const total = (levels.length * (levels.length + 1)) / 2;
	let pick = seededRandom(seed)() * total;
	for (const [index, level] of levels.entries()) {
		pick -= levels.length - index;
		if (pick < 0) {
			return level;
		}
	}
	return levels.at(-1) ?? null;
}

/**
 * The picked modifiers with the family entry made a level for the window,
 * or dropped when the family is off or the window allows no level.
 */
export function resolveBotMultiplierFamily<T extends string>(
	modifiers: readonly (T | typeof BOT_MULTIPLIER_FAMILY)[],
	playlist: BotMultiplierPlaylist,
	seed: string,
	settings: BotMultiplierSettings = DEFAULT_BOT_MULTIPLIER
): (T | BotMultiplierId)[] {
	const bigSquad = modifiers.includes("big_squad" as T);
	const level = rollBotMultiplierLevel(
		botMultiplierLevelsFor(playlist, bigSquad, settings),
		`${playlist}:${seed}:bots`
	);
	return modifiers.flatMap<T | BotMultiplierId>((id) => {
		if (id !== BOT_MULTIPLIER_FAMILY) {
			return [id as T];
		}
		return level ? [botMultiplierId(level)] : [];
	});
}

// ---------- Mission numbers ----------

/** Robots in one wave at a level: [multiplied, not multiplied] times. */
function waveRobots(wave: readonly [number, number], level: number): number {
	return wave[0] * level + wave[1];
}

/** The wave counts of a mission, or undefined when the data lacks it. */
export function missionWaveCounts(
	popfile: string | null | undefined
): readonly (readonly [number, number])[] | undefined {
	return popfile ? MVM_WAVE_COUNTS[popfile.toLowerCase()] : undefined;
}

/**
 * The highest level from `level` down that keeps every wave of the mission
 * under maxRobotsPerWave and TF2's HUD limit, or null when none does. A
 * mission the data does not know keeps its level.
 */
export function fitBotMultiplier(
	level: BotMultiplierLevel,
	popfile: string | null | undefined,
	settings: BotMultiplierSettings = DEFAULT_BOT_MULTIPLIER
): BotMultiplierLevel | null {
	const waves = missionWaveCounts(popfile);
	if (!waves) {
		return level;
	}
	const limit = Math.min(settings.maxRobotsPerWave, HUD_WAVE_ROBOTS_MAX);
	const fits = BOT_MULTIPLIER_LEVELS.filter(
		(candidate) =>
			candidate <= level &&
			waves.every((wave) => waveRobots(wave, candidate) <= limit)
	);
	return fits.at(-1) ?? null;
}

/** The window's Bot Multiplier id fitted to one mission, or null. */
export function fitBotMultiplierId(
	modifiers: readonly string[],
	popfile: string | null | undefined,
	settings: BotMultiplierSettings = DEFAULT_BOT_MULTIPLIER
): BotMultiplierId | null {
	const level = modifiers
		.map(botMultiplierLevel)
		.find((found) => found !== null);
	const fitted = level ? fitBotMultiplier(level, popfile, settings) : null;
	return fitted ? botMultiplierId(fitted) : null;
}

/** The window's modifiers for one mission: its Bot Multiplier swapped for
 * the level that mission runs (or taken out). */
export function modifiersForMission<T extends string>(
	modifiers: readonly T[],
	fitted: BotMultiplierId | null | undefined
): (T | BotMultiplierId)[] {
	return modifiers.flatMap<T | BotMultiplierId>((id) => {
		if (!isBotMultiplierId(id)) {
			return [id];
		}
		return fitted ? [fitted] : [];
	});
}

/** Robots a mission sends from `startWave` on, at a level (null: none). */
export function missionRobotCount(
	popfile: string | null | undefined,
	level: number | null,
	startWave = 1
): number | null {
	const waves = missionWaveCounts(popfile);
	if (!waves) {
		return null;
	}
	return waves
		.slice(Math.max(0, startWave - 1))
		.reduce((sum, wave) => sum + waveRobots(wave, level ?? 1), 0);
}
