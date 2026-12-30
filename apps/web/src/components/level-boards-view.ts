// The Leaderboards screen's boards: which one is open, its address, and the
// words each row of a level board shows. The ranking itself is the API's
// (game-data level-boards.ts); nothing here ranks, it only reads.

import type {
	LeaderboardScope,
	LevelBoardEntry,
	LevelBoardScope,
	MasteryClassId,
} from "@renown/game-data";
import {
	isLeaderboardScope,
	isLevelBoardScope,
	isLevelClass,
	LEVEL_CLASSES,
	levelClassLabel,
	MASTERY_RANKS,
	weaponById,
	weaponsOfClass,
} from "@renown/game-data";
import { entryMarks, type HistoryLike } from "@renown/ui/lib/back-entry";

import { formatCount, formatPlayTime, statLabel } from "./levels-view";

/** The board choices, in the order the picker shows them. */
export const LEVEL_BOARD_CHOICES: readonly {
	id: LevelBoardScope;
	label: string;
}[] = [
	{ id: "class", label: "Class level" },
	{ id: "classes", label: "All classes" },
	{ id: "weapon", label: "Weapon level" },
	{ id: "quartermaster", label: "Quartermaster" },
];

export interface LevelBoardRoute {
	/** The class picked (every scope keeps one, for the picker). */
	classId: MasteryClassId;
	scope: LevelBoardScope;
	/** The weapon picked, on weapon boards. */
	weaponId: string | null;
}

const FIRST_CLASS: MasteryClassId = LEVEL_CLASSES[0]?.id ?? "scout";

/** The weapon a class's weapon board opens on: its first one. */
export function firstWeaponOf(classId: MasteryClassId): string | null {
	return weaponsOfClass(classId)[0]?.id ?? null;
}

/**
 * A board route made whole: a known class, and on weapon boards a weapon
 * that class carries (a weapon alone picks its first class).
 */
export function levelBoardRoute(
	scope: LevelBoardScope,
	classId?: string | null,
	weaponId?: string | null
): LevelBoardRoute {
	const weapon = weaponId ? weaponById(weaponId) : undefined;
	let picked: MasteryClassId = isLevelClass(classId) ? classId : FIRST_CLASS;
	if (weapon && !isLevelClass(classId)) {
		picked = weapon.classes[0] ?? picked;
	}
	if (scope !== "weapon") {
		return { classId: picked, scope, weaponId: null };
	}
	const carried = weapon?.classes.includes(picked) ? weapon.id : null;
	return { classId: picked, scope, weaponId: carried ?? firstWeaponOf(picked) };
}

/** Reads `?board=class&class=pyro` (or weapon=, for weapon boards). */
export function parseLevelBoardRoute(search: string): LevelBoardRoute | null {
	const params = new URLSearchParams(search);
	const scope = params.get("board");
	if (!isLevelBoardScope(scope)) {
		return null;
	}
	return levelBoardRoute(scope, params.get("class"), params.get("weapon"));
}

/** The open board: one of the four leaderboards, or a level board. */
export type OpenBoard = LeaderboardScope | LevelBoardRoute;

/** The board an address without one opens. */
export const FIRST_BOARD: LeaderboardScope = "season";

/** Reads `?board=career`, or a level board (parseLevelBoardRoute). */
export function parseOpenBoard(search: string): OpenBoard {
	const board = new URLSearchParams(search).get("board");
	return isLeaderboardScope(board)
		? board
		: (parseLevelBoardRoute(search) ?? FIRST_BOARD);
}

/**
 * The board's own fields, as search params. The page also keeps the class
 * of a weapon board (the Shotgun is in several); the API needs only the
 * weapon.
 */
function routeParams(route: LevelBoardRoute, page = true): [string, string][] {
	switch (route.scope) {
		case "classes":
			return [];
		case "weapon": {
			const weapon: [string, string][] = route.weaponId
				? [["weapon", route.weaponId]]
				: [];
			return page ? [["class", route.classId], ...weapon] : weapon;
		}
		default:
			return [["class", route.classId]];
	}
}

/** The board's address, in the leaderboards on Records:
 *  `/records?view=leaderboards&board=class&class=pyro`. */
export function levelBoardHref(route: LevelBoardRoute): string {
	const params = new URLSearchParams([
		["view", "leaderboards"],
		["board", route.scope],
		...routeParams(route),
	]);
	return `/records?${params.toString()}`;
}

/** The leaderboards route's query for the board. */
export function levelBoardQuery(route: LevelBoardRoute): string {
	const params = new URLSearchParams([
		["scope", route.scope],
		...routeParams(route, false),
	]);
	return params.toString();
}

/**
 * The page's search with this board open; other params stay (the region, for
 * one). The first board needs no param.
 */
export function searchWithBoard(search: string, board: OpenBoard): string {
	const params = new URLSearchParams(search);
	for (const key of ["board", "class", "weapon"]) {
		params.delete(key);
	}
	if (typeof board !== "string") {
		params.set("board", board.scope);
		for (const [key, value] of routeParams(board)) {
			params.set(key, value);
		}
	} else if (board !== FIRST_BOARD) {
		params.set("board", board);
	}
	const text = params.toString();
	return text ? `?${text}` : "";
}

/** Puts the open board in the address, in place. The history entry keeps its
 *  marks, so Back still finds the search text and the scroll. */
export function writeOpenBoard(
	board: OpenBoard,
	history: HistoryLike = window.history,
	location: Pick<Location, "hash" | "pathname" | "search"> = window.location
): void {
	const { hash, pathname, search } = location;
	history.replaceState(
		entryMarks(history),
		"",
		`${pathname}${searchWithBoard(search, board)}${hash}`
	);
}

/** What the board ranks: "Pyro level", "Direct Hit level". */
export function levelBoardTitle(route: LevelBoardRoute): string {
	const label = levelClassLabel(route.classId);
	switch (route.scope) {
		case "classes":
			return "All classes";
		case "quartermaster":
			return `${label} Quartermaster`;
		case "weapon":
			return `${weaponById(route.weaponId ?? "")?.name ?? "Weapon"} level`;
		default:
			return `${label} level`;
	}
}

/** One line on how the board ranks. */
export function levelBoardNote(route: LevelBoardRoute): string {
	switch (route.scope) {
		case "classes":
			return "Every class level added up";
		case "quartermaster":
			return `The levels of every ${levelClassLabel(route.classId)} weapon added up`;
		case "weapon":
			return "Weapon level, then weapon XP";
		default:
			return "Class level, then class XP";
	}
}

/** A class mastery rank's name: Recruit to Master, or Unranked. */
export function masteryRankName(rank: number | undefined): string {
	const index = Math.min(
		MASTERY_RANKS.length,
		Math.max(0, Math.floor(rank ?? 0))
	);
	return index > 0
		? (MASTERY_RANKS[index - 1]?.title ?? "Unranked")
		: "Unranked";
}

/** "8,620 kills", "1.5M healing", "900 backstabs". */
export function mainCountLine(
	entry: LevelBoardEntry,
	classId?: string
): string {
	if (!entry.mainCounter || entry.mainCount === undefined) {
		return "";
	}
	return `${formatCount(entry.mainCount)} ${statLabel(entry.mainCounter, classId).toLowerCase()}`;
}

/** The value a row shows: "Lv 50", "212 levels". */
export function levelBoardValue(entry: LevelBoardEntry): {
	unit: string;
	value: string;
} {
	if (entry.unit === "levels") {
		return {
			unit: entry.value === 1 ? "level" : "levels",
			value: formatCount(entry.value),
		};
	}
	return { unit: "level", value: String(entry.value) };
}

/** The line under a name: rank and play time, Strange rank and count, or XP. */
export function levelBoardDetail(
	entry: LevelBoardEntry,
	route: LevelBoardRoute
): string {
	if (route.scope === "class") {
		return [
			masteryRankName(entry.masteryRank),
			formatPlayTime(entry.seconds ?? 0),
		]
			.filter(Boolean)
			.join(" · ");
	}
	if (route.scope === "weapon") {
		return [entry.strange ?? "", mainCountLine(entry, route.classId)]
			.filter(Boolean)
			.join(" · ");
	}
	return `${formatCount(entry.xp)} XP`;
}
