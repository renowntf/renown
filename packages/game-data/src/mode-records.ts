// Mode records (Records > Modes): each playlist that is not a plain Mission
// keeps its own world records, read from the run rows game servers already
// report (`renown_run_sessions`, one row per merc and run). Missions keep
// their time trials (timer.ts) and Gauntlet its depth board
// (gauntlet-board.ts); these are the rest:
// - Blitz, Elite Ops, Raid, Escort and Invasion: the fastest clear on each
//   map, and the most robots destroyed and the most damage in one run.
// - Civilian and Defend the Fort: the last two only, as their clock sets how
//   long every win takes.
// - Expeditions, which never end: the longest run, the most waves survived
//   and the most robots destroyed in one run (each merc's own session).
// A merc board lists each merc once, at their best. Every number is a
// stored report; a board with no row is left out.

import { isObjectivePlaylistId } from "./objective-playlists";
import type { PlaylistId } from "./playlist-ids";

export const MODE_RECORD_PLAYLISTS = [
	"blitz",
	"elite",
	"raid",
	"escort",
	"invasion",
	"civilian",
	"fort",
	"expeditions",
] as const satisfies readonly PlaylistId[];
export type ModeRecordPlaylist = (typeof MODE_RECORD_PLAYLISTS)[number];

export function isModeRecordPlaylist(
	value: unknown
): value is ModeRecordPlaylist {
	return (
		typeof value === "string" &&
		(MODE_RECORD_PLAYLISTS as readonly string[]).includes(value)
	);
}

export type ModeRecordStat =
	| "clear"
	| "robots"
	| "damage"
	| "survived"
	| "waves";

/** The run row field a stat reads. */
type ModeRecordField = "durationSeconds" | "robots" | "damage" | "wave";

export interface ModeRecordStatRule {
	/** Only rows of mercs in the run from start to clear count. */
	completed: boolean;
	field: ModeRecordField;
	id: ModeRecordStat;
	label: string;
	/** Lower is better (a clear time); else higher is. */
	lowest: boolean;
	/** A note under the board's title. */
	note: string;
	/** "map": the best run on each map; "merc": each merc's best run. */
	per: "map" | "merc";
	unit: "time" | "count";
	/** The value's word, singular and plural, for counts. */
	words: readonly [string, string];
}

export const MODE_RECORD_STAT_RULES: Readonly<
	Record<ModeRecordStat, ModeRecordStatRule>
> = {
	clear: {
		completed: true,
		field: "durationSeconds",
		id: "clear",
		label: "Fastest clear on each map",
		lowest: true,
		note: "Time spent in waves, lost tries included",
		per: "map",
		unit: "time",
		words: ["", ""],
	},
	damage: {
		completed: false,
		field: "damage",
		id: "damage",
		label: "Most damage in one run",
		lowest: false,
		note: "Each merc's best run",
		per: "merc",
		unit: "count",
		words: ["damage", "damage"],
	},
	robots: {
		completed: false,
		field: "robots",
		id: "robots",
		label: "Most robots destroyed in one run",
		lowest: false,
		note: "Each merc's best run",
		per: "merc",
		unit: "count",
		words: ["robot", "robots"],
	},
	survived: {
		completed: false,
		field: "durationSeconds",
		id: "survived",
		label: "Longest run",
		lowest: false,
		note: "Time survived in one session",
		per: "merc",
		unit: "time",
		words: ["", ""],
	},
	waves: {
		completed: false,
		field: "wave",
		id: "waves",
		label: "Most waves survived",
		lowest: false,
		note: "Waves cleared in one session",
		per: "merc",
		unit: "count",
		words: ["wave", "waves"],
	},
};

/** The boards of each mode, in the order they show. */
export const MODE_RECORD_BOARDS: Readonly<
	Record<ModeRecordPlaylist, readonly ModeRecordStat[]>
> = {
	blitz: ["clear", "robots", "damage"],
	civilian: ["robots", "damage"],
	elite: ["clear", "robots", "damage"],
	escort: ["clear", "robots", "damage"],
	expeditions: ["survived", "waves", "robots"],
	fort: ["robots", "damage"],
	invasion: ["clear", "robots", "damage"],
	raid: ["clear", "robots", "damage"],
};

/** Rows on a merc board. */
export const MODE_RECORD_LIMIT = 10;
/** Most maps on a clear board. */
export const MODE_RECORD_MAP_LIMIT = 40;

export const MODE_RECORD_SPANS = ["all", "week"] as const;
export type ModeRecordSpan = (typeof MODE_RECORD_SPANS)[number];
/** The week board: runs reported in the last seven days. */
export const MODE_RECORD_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function isModeRecordSpan(value: unknown): value is ModeRecordSpan {
	return value === "all" || value === "week";
}

/** One merc's run row, as stored. */
export interface ModeRunRow {
	classId?: string | null;
	completed?: boolean | null;
	damage?: number | null;
	displayName?: string | null;
	durationSeconds?: number | null;
	map: string;
	/** A won Raid, Escort, Civilian or Defend the Fort run: the squad's run and
	 *  its time. Its row is not `completed`, as it cleared no mission (#948). */
	objectiveWin?: { runId: string; seconds: number } | null;
	playlistId?: string | null;
	robots?: number | null;
	runId: string;
	serverId: string;
	steamId: string;
	syncedAt: Date | string;
	wave?: number | null;
}

/** The run row fields the boards read: the store's projection. */
export const MODE_RUN_FIELDS = [
	"classId",
	"completed",
	"damage",
	"displayName",
	"durationSeconds",
	"map",
	"objectiveWin",
	"playlistId",
	"robots",
	"runId",
	"serverId",
	"steamId",
	"syncedAt",
	"wave",
] as const satisfies readonly (keyof ModeRunRow)[];

export interface ModeRecordMerc {
	classId: string | null;
	displayName: string;
	steamId: string;
}

export interface ModeRecordRow {
	/** ISO time of the run's last report. */
	at: string;
	/** serverId:runId for a map record, the merc's Steam id on a merc board. */
	key: string;
	map: string;
	squad: readonly ModeRecordMerc[];
	/** Seconds for a time, else the count. */
	value: number;
}

export interface ModeRecordBoard {
	rows: readonly ModeRecordRow[];
	stat: ModeRecordStat;
}

export interface ModeRecordsOfMode {
	boards: readonly ModeRecordBoard[];
	playlistId: ModeRecordPlaylist;
}

export interface ModeRecordsAnswer {
	/** Only the modes with a row, in playlist order. */
	modes: readonly ModeRecordsOfMode[];
	span: ModeRecordSpan;
}

/**
 * The run row filters, one per stat and the modes that keep it, that hold a
 * row of some board: the records gate opens Modes from the first one.
 */
export function modeRecordSources(): Record<string, unknown>[] {
	const stats = Object.values(MODE_RECORD_STAT_RULES);
	const won = {
		"objectiveWin.seconds": { $gt: 0 },
		playlistId: {
			$in: MODE_RECORD_PLAYLISTS.filter(
				(id) =>
					isObjectivePlaylistId(id) && MODE_RECORD_BOARDS[id].includes("clear")
			),
		},
	};
	const sources: Record<string, unknown>[] = stats.flatMap((rule) => {
		const modes = MODE_RECORD_PLAYLISTS.filter((id) =>
			MODE_RECORD_BOARDS[id].includes(rule.id)
		);
		return modes.length === 0
			? []
			: [
					{
						playlistId: { $in: modes },
						[rule.field]: { $gt: 0 },
						...(rule.completed ? { completed: true } : {}),
					},
				];
	});
	return [...sources, won];
}

/** The row as the clear board reads it: a won objective run counts with the
 *  squad's run and time, not the merc's own session. */
function clearOf(row: ModeRunRow): ModeRunRow {
	const win = row.objectiveWin;
	return win
		? {
				...row,
				completed: true,
				durationSeconds: win.seconds,
				runId: win.runId,
			}
		: row;
}

function whole(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, Math.floor(value))
		: 0;
}

function iso(value: Date | string): string {
	return value instanceof Date ? value.toISOString() : String(value);
}

function mercOf(row: ModeRunRow): ModeRecordMerc {
	return {
		classId: row.classId ?? null,
		displayName: row.displayName?.trim() || `Merc ${row.steamId.slice(-4)}`,
		steamId: row.steamId,
	};
}

/** Better first; on a tie, whoever got there first. */
function better(rule: ModeRecordStatRule, a: ModeRecordRow, b: ModeRecordRow) {
	const by = rule.lowest ? a.value - b.value : b.value - a.value;
	return by || a.at.localeCompare(b.at);
}

function counts(rule: ModeRecordStatRule, row: ModeRunRow): boolean {
	return (
		whole(row[rule.field]) > 0 && (!rule.completed || row.completed === true)
	);
}

/** Each merc's best row, best first, at most `limit`. */
function mercBoard(
	rule: ModeRecordStatRule,
	rows: readonly ModeRunRow[],
	limit: number
): ModeRecordRow[] {
	const best = new Map<string, ModeRecordRow>();
	for (const row of rows) {
		if (!counts(rule, row)) {
			continue;
		}
		const entry: ModeRecordRow = {
			at: iso(row.syncedAt),
			key: row.steamId,
			map: row.map,
			squad: [mercOf(row)],
			value: whole(row[rule.field]),
		};
		const seen = best.get(row.steamId);
		if (!seen || better(rule, entry, seen) < 0) {
			best.set(row.steamId, entry);
		}
	}
	return [...best.values()].sort((a, b) => better(rule, a, b)).slice(0, limit);
}

/** The fastest cleared run on each map, by map. A run's time is the
 *  longest its mercs reported; its squad, every merc there to the clear. */
function mapBoard(
	rule: ModeRecordStatRule,
	rows: readonly ModeRunRow[],
	limit: number
): ModeRecordRow[] {
	const runs = new Map<string, { run: ModeRecordRow; squad: ModeRunRow[] }>();
	for (const row of rows.map(clearOf)) {
		if (!counts(rule, row)) {
			continue;
		}
		const key = `${row.serverId}:${row.runId}`;
		const at = iso(row.syncedAt);
		const value = whole(row[rule.field]);
		const seen = runs.get(key);
		if (seen) {
			seen.squad.push(row);
			seen.run.value = Math.max(seen.run.value, value);
			if (at > seen.run.at) {
				seen.run.at = at;
			}
			continue;
		}
		runs.set(key, {
			run: { at, key, map: row.map, squad: [], value },
			squad: [row],
		});
	}
	const best = new Map<string, ModeRecordRow>();
	for (const { run, squad } of runs.values()) {
		const entry = { ...run, squad: squad.map(mercOf) };
		const seen = best.get(run.map);
		if (!seen || better(rule, entry, seen) < 0) {
			best.set(run.map, entry);
		}
	}
	return [...best.values()]
		.sort((a, b) => a.map.localeCompare(b.map))
		.slice(0, limit);
}

/** The boards of every mode from its run rows; modes and boards with no
 *  row are left out. */
export function foldModeRecords(
	rows: readonly ModeRunRow[],
	span: ModeRecordSpan,
	limit: number = MODE_RECORD_LIMIT
): ModeRecordsAnswer {
	const modes = MODE_RECORD_PLAYLISTS.flatMap((playlistId) => {
		const own = rows.filter((row) => row.playlistId === playlistId);
		const boards = MODE_RECORD_BOARDS[playlistId].flatMap((stat) => {
			const rule = MODE_RECORD_STAT_RULES[stat];
			const board =
				rule.per === "map"
					? mapBoard(rule, own, MODE_RECORD_MAP_LIMIT)
					: mercBoard(rule, own, limit);
			return board.length > 0 ? [{ rows: board, stat }] : [];
		});
		return boards.length > 0 ? [{ boards, playlistId }] : [];
	});
	return { modes, span };
}

/** A board value as it reads: a time as `m:ss` or `h:mm:ss`, a count with
 *  its word. */
export function formatModeRecordValue(
	stat: ModeRecordStat,
	value: number
): string {
	const rule = MODE_RECORD_STAT_RULES[stat];
	const amount = whole(value);
	if (rule.unit === "time") {
		const seconds = amount % 60;
		const minutes = Math.floor(amount / 60) % 60;
		const hours = Math.floor(amount / 3600);
		const ss = String(seconds).padStart(2, "0");
		return hours > 0
			? `${hours}:${String(minutes).padStart(2, "0")}:${ss}`
			: `${minutes}:${ss}`;
	}
	const [one, many] = rule.words;
	return `${amount.toLocaleString("en-US")} ${amount === 1 ? one : many}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function parseMercs(value: unknown): ModeRecordMerc[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return value.flatMap((merc) =>
		isRecord(merc) && typeof merc.steamId === "string"
			? [
					{
						classId: typeof merc.classId === "string" ? merc.classId : null,
						displayName:
							typeof merc.displayName === "string" ? merc.displayName : "",
						steamId: merc.steamId,
					},
				]
			: []
	);
}

function parseRows(value: unknown): ModeRecordRow[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return value.flatMap((raw) =>
		isRecord(raw) && typeof raw.key === "string" && typeof raw.map === "string"
			? [
					{
						at: typeof raw.at === "string" ? raw.at : "",
						key: raw.key,
						map: raw.map,
						squad: parseMercs(raw.squad),
						value: whole(raw.value),
					},
				]
			: []
	);
}

function parseBoards(
	playlistId: ModeRecordPlaylist,
	value: unknown
): ModeRecordBoard[] {
	if (!Array.isArray(value)) {
		return [];
	}
	const kept = MODE_RECORD_BOARDS[playlistId] as readonly unknown[];
	return value.flatMap((raw) => {
		if (!(isRecord(raw) && kept.includes(raw.stat))) {
			return [];
		}
		const rows = parseRows(raw.rows);
		return rows.length > 0 ? [{ rows, stat: raw.stat as ModeRecordStat }] : [];
	});
}

/** Reads the API's answer; anything malformed is dropped, never thrown. */
export function parseModeRecords(value: unknown): ModeRecordsAnswer | null {
	if (!(isRecord(value) && Array.isArray(value.modes))) {
		return null;
	}
	const modes = value.modes.flatMap((raw) => {
		if (!(isRecord(raw) && isModeRecordPlaylist(raw.playlistId))) {
			return [];
		}
		const boards = parseBoards(raw.playlistId, raw.boards);
		return boards.length > 0 ? [{ boards, playlistId: raw.playlistId }] : [];
	});
	return { modes, span: isModeRecordSpan(value.span) ? value.span : "all" };
}
