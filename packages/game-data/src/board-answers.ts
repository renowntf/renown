// The small read-only answers beside the gate (records-gate.ts) that tell
// which options of a picker, and which mercs, have rows, so a picker lists
// only those from one read and no link leads to an empty page. Every parser
// keeps only well-formed ids; a garbled answer counts as no rows.

import { isLevelClass } from "./levels";
import { isTimerCategory, type TimerCategory } from "./timer";
import { weaponById } from "./weapon-mastery";

/** GET MERC_PAGES_PATH?ids=a,b: the mercs among them with a records page. */
export const MERC_PAGES_PATH = "/api/renown/records/mercs";
/** Most mercs one read asks about. */
export const MERC_PAGES_MAX = 100;
/** GET LEVEL_PICKS_PATH: the level boards with rows. */
export const LEVEL_PICKS_PATH = "/api/renown/records/level-picks";
/** GET BOARD_PICKS_PATH?missionId=&track=: one mission track's boards with rows. */
export const BOARD_PICKS_PATH = "/api/renown/records/board-picks";

/** A SteamID64: the id of a merc in every gate and picker answer. */
export const STEAM_ID_PATTERN = /^[0-9]{17}$/;
/** The public id of a timed run: the game server's id and its own run id. */
export const RUN_ID_PATTERN = /^[a-z0-9_-]{1,32}:[a-z0-9_-]{1,64}$/;
const PERIOD = /^[a-z0-9][a-z0-9_-]{0,63}$/;

/** The mercs (Steam ids) with a timed run on record. */
export interface MercPagesAnswer {
	mercs: readonly string[];
}

/** The level boards with rows: classes, weapons and the All classes board. */
export interface LevelPicksAnswer {
	/** Class level boards, by class id. */
	class: readonly string[];
	/** The All classes board. */
	classes: boolean;
	/** Quartermaster boards, by class id. */
	quartermaster: readonly string[];
	/** Weapon level boards, by weapon id. */
	weapon: readonly string[];
}

/** One squad size on one period of a mission track. */
export interface BoardPick {
	category: TimerCategory;
	period: string;
}

/** The boards of one mission track that hold a time. */
export interface BoardPicksAnswer {
	boards: readonly BoardPick[];
}

export const NO_LEVEL_PICKS: LevelPicksAnswer = {
	class: [],
	classes: false,
	quartermaster: [],
	weapon: [],
};

function listOf(value: unknown): unknown[] {
	return Array.isArray(value) ? value : [];
}

function record(value: unknown): Record<string, unknown> {
	return typeof value === "object" && value !== null
		? (value as Record<string, unknown>)
		: {};
}

/** Steam ids, at most MERC_PAGES_MAX, each once. */
export function steamIdsOf(value: unknown): string[] {
	return [
		...new Set(
			listOf(value).filter(
				(id): id is string =>
					typeof id === "string" && STEAM_ID_PATTERN.test(id)
			)
		),
	].slice(0, MERC_PAGES_MAX);
}

export function parseMercPages(value: unknown): MercPagesAnswer {
	return { mercs: steamIdsOf(record(value).mercs) };
}

function classIds(value: unknown): string[] {
	return listOf(value).filter(
		(id): id is string => typeof id === "string" && isLevelClass(id)
	);
}

export function parseLevelPicks(value: unknown): LevelPicksAnswer {
	const raw = record(value);
	return {
		class: classIds(raw.class),
		classes: raw.classes === true,
		quartermaster: classIds(raw.quartermaster),
		weapon: listOf(raw.weapon).filter(
			(id): id is string =>
				typeof id === "string" && weaponById(id) !== undefined
		),
	};
}

export function parseBoardPicks(value: unknown): BoardPicksAnswer {
	return {
		boards: listOf(record(value).boards).flatMap((entry): BoardPick[] => {
			const { category, period } = record(entry);
			return isTimerCategory(category) &&
				typeof period === "string" &&
				PERIOD.test(period)
				? [{ category, period }]
				: [];
		}),
	};
}

/** True when the level board (scope, class or weapon) has rows. */
export function levelBoardHasRows(
	picks: LevelPicksAnswer,
	scope: "class" | "classes" | "quartermaster" | "weapon",
	id?: string | null
): boolean {
	if (scope === "classes") {
		return picks.classes;
	}
	const ids = picks[scope];
	return id ? ids.includes(id) : ids.length > 0;
}

/** True when a mission track's board for this squad size and period holds a time. */
export function boardPickHasRows(
	picks: BoardPicksAnswer,
	category: TimerCategory | null,
	period: string | null
): boolean {
	return picks.boards.some(
		(board) =>
			(category === null || board.category === category) &&
			(period === null || board.period === period)
	);
}
