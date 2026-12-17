// The mission board of the Play screen: every mission of every playlist that
// is on right now, as one list. This file turns the playlists into rows and
// filters, sorts and groups them. No markup lives here.

import type {
	ActivityServer,
	AotSide,
	PlaylistDefinition,
	PlaylistEntry,
	PlaylistId,
	PlaylistState,
} from "@renown/game-data";
import {
	AOT_SIDES,
	isAotSide,
	isPlaylistId,
	rotationClearXp,
} from "@renown/game-data";

import { clearedBefore } from "./mission-progress";
import { serverPlaylistId } from "./playlist-data";

/** Normal is 1 and Nightmare is 5, like the diamonds on a contract. */
const DIFFICULTY_LEVELS: Readonly<Record<string, number>> = {
	advanced: 3,
	expert: 4,
	intermediate: 2,
	nightmare: 5,
	normal: 1,
};

/** 1 to 5, or 0 for a mission that names no difficulty. */
export function difficultyLevel(difficulty: string | null): number {
	return (difficulty ? DIFFICULTY_LEVELS[difficulty] : undefined) ?? 0;
}

export const BOARD_SORTS = [
	{ id: "mode", label: "Mode" },
	{ id: "ending", label: "Ending soonest" },
	{ id: "easiest", label: "Easiest first" },
	{ id: "hardest", label: "Hardest first" },
	{ id: "busiest", label: "Most mercs" },
] as const;

export type BoardSort = (typeof BOARD_SORTS)[number]["id"];

export interface BoardPrefs {
	/** Only missions with mercs on them right now. */
	live: boolean;
	/** One playlist, or every playlist. */
	mode: PlaylistId | "all";
	/** Every mission, or only the Attack on Teufort missions of one side. */
	side: AotSide | "all";
	sort: BoardSort;
	/** Only missions the signed-in player has not cleared. */
	todo: boolean;
}

export const DEFAULT_BOARD_PREFS: BoardPrefs = {
	live: false,
	mode: "all",
	side: "all",
	sort: "mode",
	todo: false,
};

export interface BoardRow {
	/** False for an endless Expedition, which has nothing to clear. */
	clearable: boolean;
	/** Cleared in this round of the rotation. */
	cleared: boolean;
	/** Cleared only in an earlier round: open again (rotation-clears.ts). */
	clearedBefore: boolean;
	/** The XP a clear pays this round; 0 for an Expedition. */
	clearXp: number;
	endsAt: string;
	entry: PlaylistEntry;
	/** 1 to 5, or 0 when the mission names no difficulty. */
	level: number;
	/** Mercs on this map in this playlist right now. */
	live: number;
	/** Mercs on this playlist right now, on any of its maps. */
	mercs: number;
	modifiers: readonly string[];
	/** Where the row stands on the board before any sorting. */
	order: number;
	playlist: PlaylistDefinition;
}

/**
 * Every mission that is on now, playlist after playlist. `cleared` holds the
 * missions cleared this round; a `MissionClears` also knows the earlier ones.
 */
export function boardRows(
	playlists: readonly PlaylistState[],
	activity: readonly ActivityServer[],
	cleared: ReadonlySet<string>
): BoardRow[] {
	const before = clearedBefore(cleared);
	const rows: BoardRow[] = [];
	for (const state of playlists) {
		const servers = activity.filter(
			(server) => serverPlaylistId(server) === state.playlist.id
		);
		const mercs = servers.reduce(
			(total, server) => total + Math.max(0, server.players),
			0
		);
		for (const entry of state.current.entries) {
			const live = servers
				.filter((server) => server.mapId === entry.mapId)
				.reduce((total, server) => total + Math.max(0, server.players), 0);
			rows.push({
				clearable: entry.mode !== "expedition",
				cleared: cleared.has(entry.id),
				clearedBefore: before.has(entry.id),
				clearXp: rotationClearXp(entry),
				endsAt: state.current.endsAt,
				entry,
				level: difficultyLevel(entry.difficulty),
				live,
				mercs,
				modifiers: state.current.modifiers,
				order: rows.length,
				playlist: state.playlist,
			});
		}
	}
	return rows;
}

/**
 * The rows the board shows. `map` is the map picked on the field map: only
 * its missions, with the other filters on top. A `side` other than "all"
 * keeps only the Attack on Teufort missions of that side.
 */
export function filterRows(
	rows: readonly BoardRow[],
	prefs: Pick<BoardPrefs, "live" | "mode" | "todo"> & {
		map?: string | null;
		side?: BoardPrefs["side"];
	}
): BoardRow[] {
	const side = prefs.side ?? "all";
	return rows.filter(
		(row) =>
			!(prefs.map && row.entry.mapId !== prefs.map) &&
			(prefs.mode === "all" || row.playlist.id === prefs.mode) &&
			(side === "all" || row.entry.aotSide === side) &&
			!(prefs.todo && (row.cleared || !row.clearable)) &&
			!(prefs.live && row.live === 0)
	);
}

/** A mission with no difficulty goes last, whichever way the list runs. */
function byLevel(a: BoardRow, b: BoardRow, direction: 1 | -1): number {
	if ((a.level === 0) !== (b.level === 0)) {
		return a.level === 0 ? 1 : -1;
	}
	return (a.level - b.level) * direction;
}

export function sortRows(
	rows: readonly BoardRow[],
	sort: BoardSort
): BoardRow[] {
	const byBoard = (a: BoardRow, b: BoardRow) => a.order - b.order;
	const compare: Record<BoardSort, (a: BoardRow, b: BoardRow) => number> = {
		busiest: (a, b) => b.live - a.live || byBoard(a, b),
		easiest: (a, b) => byLevel(a, b, 1) || byBoard(a, b),
		ending: (a, b) =>
			Date.parse(a.endsAt) - Date.parse(b.endsAt) || byBoard(a, b),
		hardest: (a, b) => byLevel(a, b, -1) || byBoard(a, b),
		mode: byBoard,
	};
	return rows.toSorted(compare[sort]);
}

export interface BoardBand {
	endsAt: string;
	/** Mercs on this playlist right now, on any of its maps. */
	mercs: number;
	modifiers: readonly string[];
	playlist: PlaylistDefinition;
	rows: readonly BoardRow[];
}

/** The rows by playlist, in the order the playlists come in. */
export function boardBands(rows: readonly BoardRow[]): BoardBand[] {
	const bands = new Map<PlaylistId, BoardBand>();
	for (const row of rows.toSorted((a, b) => a.order - b.order)) {
		const band = bands.get(row.playlist.id);
		if (band) {
			bands.set(row.playlist.id, { ...band, rows: [...band.rows, row] });
			continue;
		}
		bands.set(row.playlist.id, {
			endsAt: row.endsAt,
			mercs: row.mercs,
			modifiers: row.modifiers,
			playlist: row.playlist,
			rows: [row],
		});
	}
	return [...bands.values()];
}

/** A heading on the board over the playlists that rotate at the same pace. */
export interface BoardCadenceGroup {
	bands: readonly BoardBand[];
	cadence: PlaylistDefinition["cadence"];
	/** When the group's rotation turns over next: its soonest band end. */
	endsAt: string;
	label: string;
	/** What turns over, in a few words. */
	note: string;
}

const CADENCE_GROUPS: readonly {
	cadence: PlaylistDefinition["cadence"];
	label: string;
	note: string;
}[] = [
	{ cadence: "daily", label: "Daily", note: "New maps every day" },
	{ cadence: "weekly", label: "Weekly", note: "New missions every Tuesday" },
	{ cadence: "slot", label: "Every 2 hours", note: "A new map every 2 hours" },
];

/**
 * The bands under Daily, Weekly and Every 2 hours, in that order, each group
 * keeping the bands' own order. A group with no band is left out.
 */
export function cadenceGroups(
	bands: readonly BoardBand[]
): BoardCadenceGroup[] {
	const groups: BoardCadenceGroup[] = [];
	for (const group of CADENCE_GROUPS) {
		const inGroup = bands.filter(
			(band) => band.playlist.cadence === group.cadence
		);
		if (inGroup.length === 0) {
			continue;
		}
		const endsAt = inGroup.reduce(
			(soonest, band) =>
				Date.parse(band.endsAt) < Date.parse(soonest) ? band.endsAt : soonest,
			inGroup[0]?.endsAt ?? ""
		);
		groups.push({ ...group, bands: inGroup, endsAt });
	}
	// A pace this list does not know yet still gets its playlists shown.
	const known = new Set(CADENCE_GROUPS.map((group) => group.cadence));
	const rest = bands.filter((band) => !known.has(band.playlist.cadence));
	if (rest.length > 0) {
		groups.push({
			bands: rest,
			cadence: rest[0]?.playlist.cadence ?? "daily",
			endsAt: rest[0]?.endsAt ?? "",
			label: "More",
			note: "",
		});
	}
	return groups;
}

/** The paces whose group head has Queue all (owner, 15 Dec 2026, #70). */
export const QUEUE_ALL_CADENCES: readonly PlaylistDefinition["cadence"][] = [
	"daily",
	"weekly",
];

/**
 * What a group's Queue all ticks: the group's missions the party may queue
 * for (`available`), in board order. None for a pace without Queue all.
 */
export function groupQueueable(
	group: BoardCadenceGroup,
	available: readonly string[]
): string[] {
	if (!QUEUE_ALL_CADENCES.includes(group.cadence)) {
		return [];
	}
	return group.bands
		.flatMap((band) => band.rows.map((row) => row.entry.id))
		.filter((id) => available.includes(id));
}

/** The sides the side filter offers: the sides of the AOT missions on the
 * board, in AOT_SIDES order, and the one picked even when none is left. */
export function boardSides(
	rows: readonly BoardRow[],
	picked: BoardPrefs["side"]
): AotSide[] {
	return AOT_SIDES.filter(
		(side) => side === picked || rows.some((row) => row.entry.aotSide === side)
	);
}

/** How many missions each playlist has on the board. */
export function modeCounts(
	rows: readonly BoardRow[]
): ReadonlyMap<PlaylistId, number> {
	const counts = new Map<PlaylistId, number>();
	for (const row of rows) {
		counts.set(row.playlist.id, (counts.get(row.playlist.id) ?? 0) + 1);
	}
	return counts;
}

/** The playlist a mission on the board belongs to. */
export function playlistOfEntry(
	playlists: readonly PlaylistState[],
	entryId: string
): PlaylistId | null {
	for (const state of playlists) {
		if (state.current.entries.some((entry) => entry.id === entryId)) {
			return state.playlist.id;
		}
	}
	return null;
}

export const BOARD_PREFS_KEY = "renown.board.v1";

/** The field map's filter, for this tab only (sessionStorage). */
export const BOARD_MAP_KEY = "renown.board.map.v1";

/** The map the board filters by: the one saved, while missions run on it. */
export function boardMap(
	rows: readonly BoardRow[],
	map: string | null
): string | null {
	return map && rows.some((row) => row.entry.mapId === map) ? map : null;
}

/** The saved filter and sort, with anything unknown set back to the default. */
export function parseBoardPrefs(raw: string | null): BoardPrefs {
	if (!raw) {
		return DEFAULT_BOARD_PREFS;
	}
	let saved: Partial<Record<keyof BoardPrefs, unknown>>;
	try {
		const parsed: unknown = JSON.parse(raw);
		if (typeof parsed !== "object" || parsed === null) {
			return DEFAULT_BOARD_PREFS;
		}
		saved = parsed;
	} catch {
		return DEFAULT_BOARD_PREFS;
	}
	const sort = BOARD_SORTS.find((option) => option.id === saved.sort)?.id;
	return {
		live: saved.live === true,
		mode: isPlaylistId(saved.mode) ? saved.mode : "all",
		// Prefs saved before the side filter have none: every mission.
		side: isAotSide(saved.side) ? saved.side : "all",
		sort: sort ?? DEFAULT_BOARD_PREFS.sort,
		todo: saved.todo === true,
	};
}
