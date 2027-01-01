// Contracts model: the types, filter defaults and pure sort and filter
// helpers shared by the mission and season contract boards.

import type { PortalSnapshot } from "@renown/game-data";

import { findsWords } from "@/lib/find-words";

import { DIFFICULTY_LABELS } from "../playlist-data";

export type Mission = PortalSnapshot["missionCatalog"][number];
export type SeasonContract = PortalSnapshot["seasonContracts"][number];
export type Status = "all" | "open" | "done";
export type MissionSort =
	| "map"
	| "easy"
	| "hard"
	| "long"
	| "short"
	| "name"
	| "progress";
export type SeasonSort = "board" | "progress" | "name";

export interface MissionFilters {
	difficulties: readonly string[];
	maps: readonly string[];
	query: string;
	rotation: boolean;
	sort: MissionSort;
	status: Status;
}

export interface SeasonFilters {
	sort: SeasonSort;
	status: Status;
}

export interface MissionRow {
	done: boolean;
	entry: Mission;
	goal: number;
	index: number;
	level: number;
	mapLabel: string;
	progress: number;
	rotation: boolean;
}

/** Easiest first. A mission's level is its place in this list, from 1. */
export const DIFFICULTY_ORDER = [
	"normal",
	"intermediate",
	"advanced",
	"expert",
	"nightmare",
] as const;

export const MISSION_SORTS: readonly {
	id: MissionSort;
	label: string;
	personal?: boolean;
}[] = [
	{ id: "map", label: "Map" },
	{ id: "easy", label: "Easiest first" },
	{ id: "hard", label: "Hardest first" },
	{ id: "long", label: "Most waves" },
	{ id: "short", label: "Fewest waves" },
	{ id: "name", label: "Name, A to Z" },
	{ id: "progress", label: "Closest to done", personal: true },
];

export const SEASON_SORTS: readonly {
	id: SeasonSort;
	label: string;
	personal?: boolean;
}[] = [
	{ id: "board", label: "Board order" },
	{ id: "progress", label: "Closest to done", personal: true },
	{ id: "name", label: "Name, A to Z" },
];

export const NO_MISSION_FILTERS: MissionFilters = {
	difficulties: [],
	maps: [],
	query: "",
	rotation: false,
	sort: "map",
	status: "all",
};

export const NO_SEASON_FILTERS: SeasonFilters = {
	sort: "board",
	status: "all",
};

// The last filters stay while the tab is open, so a trip to Play and back does
// not reset the board. Only click handlers write here, never the server.
export const remembered = {
	mission: NO_MISSION_FILTERS,
	season: NO_SEASON_FILTERS,
};

export function difficultyLabel(id: string): string {
	return DIFFICULTY_LABELS[id] ?? id;
}

export function waveCount(waves: number): string {
	return waves === 1 ? "1 wave" : `${waves} waves`;
}

/**
 * The contract that stands for a mission on the boards: its clear. A mission
 * can also be this week's order, whose waves say nothing about a clear.
 */
export function missionContractOf(
	contracts: PortalSnapshot["missionContracts"],
	missionId: string
): PortalSnapshot["missionContracts"][number] | undefined {
	const own = contracts.filter((contract) => contract.mission === missionId);
	return (
		own.find((contract) => contract.statKey === "missionsCompleted") ?? own[0]
	);
}

/** What a mission clear asks, in words a merc acts on (#227). */
export function clearObjective(waves: number): string {
	return waves === 1 ? "Clear its wave" : `Clear all ${waves} waves`;
}

export function toggled(
	list: readonly string[],
	id: string
): readonly string[] {
	return list.includes(id)
		? list.filter((entry) => entry !== id)
		: [...list, id];
}

export function ratio(progress: number, goal: number): number {
	return goal > 0 ? Math.min(progress / goal, 1) : 0;
}

/** Open work first, the nearest to its goal on top, paid work last. */
export function byProgress(
	a: { done: boolean; goal: number; progress: number },
	b: { done: boolean; goal: number; progress: number }
): number {
	if (a.done !== b.done) {
		return a.done ? 1 : -1;
	}
	return ratio(b.progress, b.goal) - ratio(a.progress, a.goal);
}

export function matchesStatus(done: boolean, status: Status): boolean {
	if (status === "all") {
		return true;
	}
	return status === "done" ? done : !done;
}

/** Does this mission pass the filters? `skip` leaves one group out, which is
 * how a chip counts what it would show if it were pressed. */
export function passes(
	row: MissionRow,
	filters: MissionFilters,
	skip?: "difficulties" | "maps"
): boolean {
	const names = [row.entry.name, row.mapLabel, row.entry.mapId];
	if (!findsWords(filters.query, names)) {
		return false;
	}
	if (filters.rotation && !row.rotation) {
		return false;
	}
	if (!matchesStatus(row.done, filters.status)) {
		return false;
	}
	if (
		skip !== "maps" &&
		filters.maps.length > 0 &&
		!filters.maps.includes(row.entry.mapId)
	) {
		return false;
	}
	return (
		skip === "difficulties" ||
		filters.difficulties.length === 0 ||
		filters.difficulties.includes(row.entry.difficulty)
	);
}

export function sortMissions(
	rows: readonly MissionRow[],
	sort: MissionSort
): MissionRow[] {
	const sorted = [...rows];
	const byBoard = (a: MissionRow, b: MissionRow) => a.index - b.index;
	const compare: Record<MissionSort, (a: MissionRow, b: MissionRow) => number> =
		{
			easy: (a, b) =>
				a.level - b.level || a.entry.waves - b.entry.waves || byBoard(a, b),
			hard: (a, b) =>
				b.level - a.level || b.entry.waves - a.entry.waves || byBoard(a, b),
			long: (a, b) => b.entry.waves - a.entry.waves || byBoard(a, b),
			map: byBoard,
			name: (a, b) => a.entry.name.localeCompare(b.entry.name),
			progress: (a, b) => byProgress(a, b) || byBoard(a, b),
			short: (a, b) => a.entry.waves - b.entry.waves || byBoard(a, b),
		};
	return sorted.sort(compare[sort]);
}
