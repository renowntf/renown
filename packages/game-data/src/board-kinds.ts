// The kinds of game-server data the boards are made of, and the pages each
// kind fills (owner's rule, 8 Dec 2026): a board with no rows is left out
// whole, and a page whose every board is empty answers 404. The API answers
// one yes or no per kind (records-gate.ts); every page rule below is read
// from this one list, never written again per page.

/** The pages of the boards, by id. */
export const BOARD_PAGES = [
	/** /stats: every sub-tab. */
	"stats",
	/** /records: the hub and its views. */
	"records",
	/** /records/map: the wall of maps. */
	"recordsMaps",
	/** /records/map/[mapId]: one map's profile. */
	"recordsMap",
	/** /records/[missionId]: one mission's boards. */
	"recordsMission",
	/** /records/player/[steamId]: one merc's records. */
	"recordsPlayer",
	/** /records/run/[runId]: one timed run. */
	"recordsRun",
] as const;
export type BoardPageId = (typeof BOARD_PAGES)[number];

/** The pages that stand for one thing (a map, a mission, a merc, a run):
 *  open only when that thing itself has rows, too. */
export const ENTITY_PAGES = [
	"recordsMap",
	"recordsMission",
	"recordsPlayer",
	"recordsRun",
] as const satisfies readonly BoardPageId[];
export type EntityPageId = (typeof ENTITY_PAGES)[number];

export interface BoardKind {
	/** The boards this kind fills. */
	boards: string;
	id: string;
	pages: readonly BoardPageId[];
	/** What the API counts: where game servers' reports land. */
	source: string;
}

export const BOARD_KINDS = [
	{
		boards:
			"Leaderboards: Season, Career level, Fastest Mission, Deepest Expedition; Play's Top mercs",
		id: "leaderboards",
		pages: ["stats"],
		source: "renown_leaderboard_entries",
	},
	{
		boards: "Class level and All classes boards; Classes and weapons",
		id: "levels",
		pages: ["stats"],
		source: "renown_levels",
	},
	{
		boards: "Weapon level and Quartermaster boards",
		id: "weapons",
		pages: ["stats"],
		source: "renown_weapon_mastery",
	},
	{
		boards: "Right now: mercs in the field and servers up",
		id: "servers",
		pages: ["stats"],
		source: "renown_server_heartbeats, renown_server_progress (online now)",
	},
	{
		boards:
			"Latest runs, the wall of maps, map pages and their field report, the All of Renown strip",
		id: "runs",
		pages: ["stats", "records", "recordsMaps", "recordsMap"],
		source: "renown_run_sessions",
	},
	{
		boards: "Gauntlet: deepest this week and of all time",
		id: "gauntlet",
		pages: ["records"],
		source: "renown_run_sessions (Gauntlet runs)",
	},
	{
		boards:
			"Time trials: mission boards, ranking, Top mercs, Your records, a merc's personal bests, run reports",
		id: "timer",
		pages: ["records", "recordsMission", "recordsPlayer", "recordsRun"],
		source: "renown_timer_pbs",
	},
	{
		boards: "Recent records and Latest records",
		id: "timerFeed",
		pages: ["records"],
		source: "renown_timer_feed",
	},
	{
		// The sheets are built (apps/web mvm-stats.tsx, mvm-stat-boards.tsx)
		// and gate themselves on this kind, but no page shows them, so their
		// rows open no page: a merc with stats and no timed run has nothing
		// on /records/player to show.
		boards: "MvM stat sheets: a merc's shelf, my stats, all mercs, stat boards",
		id: "mvmStats",
		pages: [],
		source: "renown_stat_totals",
	},
] as const satisfies readonly BoardKind[];

export type BoardKindId = (typeof BOARD_KINDS)[number]["id"];

/** One yes or no per kind: true only when it has at least one row. */
export type BoardKinds = Readonly<Record<BoardKindId, boolean>>;

export const BOARD_KIND_IDS: readonly BoardKindId[] = BOARD_KINDS.map(
	(kind) => kind.id
);

/** Every kind closed: before the API answers, and when it cannot. */
export const NO_BOARD_KINDS: BoardKinds = Object.fromEntries(
	BOARD_KIND_IDS.map((id) => [id, false])
) as Record<BoardKindId, boolean>;

/** The kinds that fill a page, read from BOARD_KINDS. */
export function kindsOfPage(page: BoardPageId): BoardKindId[] {
	return BOARD_KINDS.filter((kind) =>
		(kind.pages as readonly BoardPageId[]).includes(page)
	).map((kind) => kind.id);
}

/** A page is open when any of its kinds has rows. */
export function pageOpen(page: BoardPageId, kinds: BoardKinds): boolean {
	return kindsOfPage(page).some((kind) => kinds[kind]);
}

/** True when any page is open: the gate's old single word. A kind that
 *  fills no page (the MvM sheets) opens nothing, so it does not count. */
export function anyPageOpen(kinds: BoardKinds): boolean {
	return BOARD_PAGES.some((page) => pageOpen(page, kinds));
}

export function isEntityPage(page: BoardPageId): page is EntityPageId {
	return (ENTITY_PAGES as readonly string[]).includes(page);
}
