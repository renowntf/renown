// The addresses of every Records screen: reading one into a route, and
// writing a route back into the shortest address. No markup, no requests.

import type {
	PlayerRegionId,
	RecordsHubView,
	TimerCategory,
	TimerTrack,
} from "@renown/game-data";
import {
	isPlayerRegionId,
	isRecordsHubView,
	isTimerTrack,
	TIMER_ALL_TIME,
} from "@renown/game-data";

import { timerCategoryOf, timerTrackOf } from "./timer-parse";

export type { RecordsHubView } from "@renown/game-data";

export type RecordsRoute =
	| {
			kind: "hub";
			/** Records > Modes: the mode and span on screen (?mode=, ?span=). */
			mode?: string | null;
			/** Ranking: the page on screen (?page=); the first without. */
			page?: number;
			period: string;
			/** Ranking, Leaderboards and MvM stats: one region's mercs (?region=). */
			region?: PlayerRegionId;
			span?: string | null;
			track: TimerTrack | null;
			view: RecordsHubView;
	  }
	| {
			category: TimerCategory;
			kind: "board";
			missionId: string;
			page: number;
			period: string;
			/** One region's mercs (?region=); every region without. */
			region?: PlayerRegionId;
			track: TimerTrack;
	  }
	| { kind: "run"; runId: string }
	| { kind: "player"; steamId: string }
	| { kind: "map"; mapId: string };

const TRAILING_SLASHES = /\/+$/;

/** The wall of every map: the way in to each map's profile. */
export const MAPS_HREF = "/records/map";

/** Rows on one page of a board. */
export const BOARD_PAGE_SIZE = 25;

function decode(part: string): string {
	try {
		return decodeURIComponent(part);
	} catch {
		return part;
	}
}

/** The hub views with a region picker (region-filter.tsx). */
const REGION_VIEWS: readonly RecordsHubView[] = [
	"leaderboards",
	"mvm",
	"ranking",
];

/** The region an address asks for; none for an id nobody knows. */
function regionOf(query: URLSearchParams): { region?: PlayerRegionId } {
	const region = query.get("region");
	return isPlayerRegionId(region) ? { region } : {};
}

/** The page an address asks for: the first for anything that is no page. */
function pageOf(query: URLSearchParams): number {
	const page = Number(query.get("page"));
	return Number.isInteger(page) && page > 1 ? page : 1;
}

/** The same address with another region, back on its first page. The rest of
 *  the query stays, such as the level board that is open. */
export function searchWithRegion(
	search: string,
	region: PlayerRegionId | null
): string {
	const query = new URLSearchParams(search);
	query.delete("page");
	query.delete("region");
	if (region) {
		query.set("region", region);
	}
	return withQuery("", query);
}

/** The records screen an address stands for. Anything else is the hub. */
export function parseRecordsLocation(
	pathname: string,
	search: string
): RecordsRoute {
	const query = new URLSearchParams(search);
	const parts = pathname
		.replace(TRAILING_SLASHES, "")
		.split("/")
		.filter(Boolean)
		.slice(1)
		.map(decode);
	const period = query.get("period") || TIMER_ALL_TIME;
	const [first, second] = parts;
	if (first === "run" && second) {
		return { kind: "run", runId: second };
	}
	if (first === "player" && second) {
		return { kind: "player", steamId: second };
	}
	if (first === "map" && second) {
		return { kind: "map", mapId: second };
	}
	// /records/map with no map named is the wall of every map.
	if (first === "map") {
		return { kind: "hub", period, track: null, view: "maps" };
	}
	if (first && first !== "run" && first !== "player" && first !== "map") {
		return {
			category: timerCategoryOf(query.get("category")),
			kind: "board",
			missionId: first,
			page: pageOf(query),
			period,
			...regionOf(query),
			track: timerTrackOf(query.get("track")),
		};
	}
	const asked = query.get("view");
	const view = isRecordsHubView(asked) ? asked : null;
	const filter = query.get("track");
	const hub: RecordsRoute = {
		kind: "hub",
		period,
		...regionOf(query),
		track: isTimerTrack(filter) ? filter : null,
		view: view ?? "missions",
	};
	if (view === "modes") {
		return { ...hub, mode: query.get("mode"), span: query.get("span") };
	}
	return view === "ranking" ? { ...hub, page: pageOf(query) } : hub;
}

function withQuery(path: string, query: URLSearchParams): string {
	const rest = query.toString();
	return rest ? `${path}?${rest}` : path;
}

function hubHref(route: Extract<RecordsRoute, { kind: "hub" }>): string {
	if (route.view === "maps") {
		return MAPS_HREF;
	}
	const query = new URLSearchParams();
	if (route.view !== "missions") {
		query.set("view", route.view);
	}
	if (route.view === "missions" && route.track) {
		query.set("track", route.track);
	}
	if (route.view === "ranking" && route.period !== TIMER_ALL_TIME) {
		query.set("period", route.period);
	}
	if (route.view === "modes" && route.mode) {
		query.set("mode", route.mode);
	}
	if (route.view === "modes" && route.span && route.span !== "all") {
		query.set("span", route.span);
	}
	if (route.region && REGION_VIEWS.includes(route.view)) {
		query.set("region", route.region);
	}
	if (route.view === "ranking" && route.page && route.page > 1) {
		query.set("page", String(route.page));
	}
	return withQuery("/records", query);
}

function boardRouteHref(
	route: Extract<RecordsRoute, { kind: "board" }>
): string {
	const query = new URLSearchParams();
	if (route.track !== "mission") {
		query.set("track", route.track);
	}
	if (route.category !== "any") {
		query.set("category", route.category);
	}
	if (route.period !== TIMER_ALL_TIME) {
		query.set("period", route.period);
	}
	if (route.region) {
		query.set("region", route.region);
	}
	if (route.page > 1) {
		query.set("page", String(route.page));
	}
	return withQuery(`/records/${encodeURIComponent(route.missionId)}`, query);
}

/** The address of a records screen. Defaults are left out. */
export function recordsHref(route: RecordsRoute): string {
	switch (route.kind) {
		case "hub":
			return hubHref(route);
		case "board":
			return boardRouteHref(route);
		case "run":
			return `/records/run/${encodeURIComponent(route.runId)}`;
		case "player":
			return `/records/player/${encodeURIComponent(route.steamId)}`;
		case "map":
			return `/records/map/${encodeURIComponent(route.mapId)}`;
		default:
			return "/records";
	}
}

/** A board's address, with the usual defaults. */
export function boardHref(
	missionId: string,
	boardTrack: TimerTrack,
	options: { category?: TimerCategory; period?: string } = {}
): string {
	return recordsHref({
		category: options.category ?? "any",
		kind: "board",
		missionId,
		page: 1,
		period: options.period ?? TIMER_ALL_TIME,
		track: boardTrack,
	});
}

/**
 * The mission id a run is kept under: the population file name with every
 * character outside a-z, 0-9, "_" and "-" turned into "-", as the game
 * server reports it.
 */
export function timerMissionId(popfile: string): string {
	return popfile.toLowerCase().replaceAll(/[^a-z0-9_-]/g, "-");
}

/** What the old Stats page's hashes name on Records: its sub-tabs are hub
 *  views now, and its time trials and maps were moved here before. */
const OLD_STATS_HASHES: Readonly<Record<string, string>> = {
	"#achievements": "/records?view=achievements",
	"#classes": "/records?view=classes",
	"#maps": MAPS_HREF,
	"#mvm": "/records?view=mvm",
	"#records": "/records",
};

/** The Records address an old /stats#hash link names, or null for any
 *  other hash. */
export function oldStatsHashHref(hash: string): string | null {
	return OLD_STATS_HASHES[hash] ?? null;
}

/** Where an old /stats address goes, its query kept: a level board
 *  (`/stats?board=class&class=pyro`) opens in Leaderboards, the page itself
 *  on the Records hub. */
export function statsRedirectHref(query: URLSearchParams): string {
	if (query.size === 0) {
		return "/records";
	}
	const kept = new URLSearchParams([["view", "leaderboards"]]);
	for (const [key, value] of query) {
		if (key !== "view") {
			kept.append(key, value);
		}
	}
	return `/records?${kept.toString()}`;
}
