// The kinds of game-server data the boards are made of, and the pages each
// kind fills (owner's rule, 8 Dec 2026): a board with no rows is left out
// whole, and a page whose every board is empty answers 404. The API answers
// one yes or no per kind (records-gate.ts); every page rule below is read
// from this one list, never written again per page.
//
// The maps are no board (13 Dec 2026): the wall of maps and each map's
// profile are game data, every map with a mission, so they stand from day
// one (CATALOG_PAGES). The boards on them (a map's field report, its record
// times) still show only with rows.

/** The pages of the boards, by id. Stats was a page of its own until 12 Dec
 *  2026: its boards are views of the Records hub now, and /stats opens the
 *  signed-in merc's own page (apps/web app/stats). */
export const BOARD_PAGES = [
	/** /records: the hub and its views, the leaderboards too. */
	"records",
	/** /records/map: the wall of maps. */
	"recordsMaps",
	/** /records/map/[mapId]: one map's profile. */
	"recordsMap",
	/** /records/[missionId]: one mission's boards. */
	"recordsMission",
	/** /records/player/[steamId]: one merc's page, open for every merc with
	 *  a Renown account (MERC_PAGE below), whatever the boards hold. */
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

/** The pages made of game data, open whatever the boards hold: the hub (its
 *  Maps view always stands), the wall of maps and a map's profile (open for
 *  every map with a mission, mapHasProfile in board-catalog.ts). */
export const CATALOG_PAGES = [
	"records",
	"recordsMaps",
	"recordsMap",
] as const satisfies readonly BoardPageId[];

export function isCatalogPage(page: BoardPageId): boolean {
	return (CATALOG_PAGES as readonly string[]).includes(page);
}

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
		pages: ["records"],
		source: "renown_leaderboard_entries",
	},
	{
		boards: "Class level and All classes boards; Classes and weapons",
		id: "levels",
		pages: ["records"],
		source: "renown_levels",
	},
	{
		boards: "Weapon level and Quartermaster boards",
		id: "weapons",
		pages: ["records"],
		source: "renown_weapon_mastery",
	},
	{
		boards: "Right now: mercs in the field and servers up",
		id: "servers",
		pages: ["records"],
		source: "renown_server_heartbeats, renown_server_progress (online now)",
	},
	{
		boards:
			"Latest runs, Completionists, the wall of maps, map pages and their field report, the All of Renown strip",
		id: "runs",
		pages: ["records", "recordsMaps", "recordsMap"],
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
			"Mode records: Blitz, Elite Ops, Raid, Escort, Invasion and Expeditions",
		id: "modes",
		pages: ["records"],
		source: "renown_run_sessions (runs of those modes)",
	},
	{
		boards:
			"Time trials: mission boards, ranking, Top mercs, Your records, a merc's personal bests, run reports",
		id: "timer",
		pages: ["records", "recordsMission", "recordsRun"],
		source: "renown_timer_pbs",
	},
	{
		boards: "Recent records and Latest records",
		id: "timerFeed",
		pages: ["records"],
		source: "renown_timer_feed",
	},
	{
		// Records > MvM stats (all mercs, stat boards); a merc's own sheet is
		// on their page, which is open without any board.
		boards: "MvM stats: all mercs, stat boards, a merc's own sheet",
		id: "mvmStats",
		pages: ["records"],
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

/** A merc's own page: open for every merc with a Renown account, whatever
 *  the boards hold (the merc rule is the API's, GET MERC_PAGES_PATH). Their
 *  timed runs are one part of it, shown while they have one. */
export const MERC_PAGE = "recordsPlayer" as const satisfies BoardPageId;

/** A page is open when any of its kinds has rows; a merc's page always is
 *  (whether that merc has one is asked of the API), and so is a page of game
 *  data (CATALOG_PAGES; whether that map has one is game data too). */
export function pageOpen(page: BoardPageId, kinds: BoardKinds): boolean {
	return (
		page === MERC_PAGE ||
		isCatalogPage(page) ||
		kindsOfPage(page).some((kind) => kinds[kind])
	);
}

/** True when any board page is open: the gate's old single word. Always,
 *  since the wall of maps stands on game data; kept for the field manual's
 *  Records link (records-open.json). */
export function anyPageOpen(kinds: BoardKinds): boolean {
	return BOARD_PAGES.some(
		(page) => page !== MERC_PAGE && pageOpen(page, kinds)
	);
}

export function isEntityPage(page: BoardPageId): page is EntityPageId {
	return (ENTITY_PAGES as readonly string[]).includes(page);
}
