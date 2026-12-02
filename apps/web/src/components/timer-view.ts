// Timed missions, as the Records screens show them: reading the API's
// answers, the addresses of every records screen, and the small text helpers.
// No markup and no requests live here, so all of it can be tested on its own.
// The rules of the timer (formats, points, tiers) live in `timer.ts` of
// @renown/game-data, not here.

import type {
	TimerBoard,
	TimerBoardRow,
	TimerCategory,
	TimerFeedEntry,
	TimerFeedKind,
	TimerIndex,
	TimerMissionSummary,
	TimerPersonalBest,
	TimerPlayer,
	TimerRanking,
	TimerRankingRow,
	TimerRunDetail,
	TimerSquadMember,
	TimerTier,
	TimerTrack,
} from "@renown/game-data";
import {
	isTimerCategory,
	isTimerTrack,
	TIMER_ALL_TIME,
	TIMER_TIERS,
} from "@renown/game-data";

/* ------------------------------------------------------------------------ */
/* Reading the API                                                           */
/* ------------------------------------------------------------------------ */

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
	return typeof value === "string" && value.trim() ? value : null;
}

/** A whole number of at least zero, or null. */
function whole(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, Math.round(value))
		: null;
}

/** A place on a board: 1 or more, or null. */
function place(value: unknown): number | null {
	const parsed = whole(value);
	return parsed !== null && parsed >= 1 ? parsed : null;
}

function list<T>(value: unknown, parse: (item: unknown) => T | null): T[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return value.flatMap((item) => {
		const parsed = parse(item);
		return parsed === null ? [] : [parsed];
	});
}

function times(value: unknown): number[] {
	return list(value, whole);
}

function date(value: unknown): string | null {
	const raw = text(value);
	return raw && Number.isFinite(Date.parse(raw)) ? raw : null;
}

function track(value: unknown): TimerTrack {
	return isTimerTrack(value) ? value : "mission";
}

function category(value: unknown): TimerCategory {
	return isTimerCategory(value) ? value : "any";
}

function parseSquadMember(value: unknown): TimerSquadMember | null {
	if (!isRecord(value)) {
		return null;
	}
	const steamId = text(value.steamId);
	if (!steamId) {
		return null;
	}
	return {
		displayName: text(value.displayName) ?? "Mercenary",
		fromStart: value.fromStart !== false,
		steamId,
	};
}

function squad(value: unknown): TimerSquadMember[] {
	return list(value, parseSquadMember);
}

export function parseBoardRow(value: unknown): TimerBoardRow | null {
	if (!isRecord(value)) {
		return null;
	}
	const runId = text(value.runId);
	const timeMs = whole(value.timeMs);
	const rank = place(value.place);
	if (!(runId && timeMs && rank)) {
		return null;
	}
	return {
		finishedAt: date(value.finishedAt) ?? new Date(0).toISOString(),
		gapMs: whole(value.gapMs) ?? 0,
		place: rank,
		points: whole(value.points) ?? 0,
		runId,
		splitsMs: times(value.splitsMs),
		squad: squad(value.squad),
		timeMs,
	};
}

export function parseTimerBoard(value: unknown): TimerBoard | null {
	if (!(isRecord(value) && Array.isArray(value.rows))) {
		return null;
	}
	const rows = list(value.rows, parseBoardRow);
	return {
		category: category(value.category),
		finishers: whole(value.finishers) ?? 0,
		missionId: text(value.missionId) ?? "",
		period: text(value.period) ?? TIMER_ALL_TIME,
		rows,
		total: Math.max(whole(value.total) ?? 0, rows.length),
		track: track(value.track),
		you: parseBoardRow(value.you),
	};
}

function parseYou(value: unknown): TimerMissionSummary["you"] {
	if (!isRecord(value)) {
		return null;
	}
	const rank = place(value.place);
	const timeMs = whole(value.timeMs);
	return rank && timeMs ? { place: rank, timeMs } : null;
}

function parseMissionSummary(value: unknown): TimerMissionSummary | null {
	if (!isRecord(value)) {
		return null;
	}
	const missionId = text(value.missionId);
	if (!missionId) {
		return null;
	}
	return {
		finishers: whole(value.finishers) ?? 0,
		mapId: text(value.mapId) ?? "",
		missionId,
		record: parseBoardRow(value.record),
		seasonRecord: parseBoardRow(value.seasonRecord),
		title: text(value.title) ?? missionId,
		track: track(value.track),
		waves: whole(value.waves) ?? 0,
		you: parseYou(value.you),
	};
}

export function parseTimerIndex(value: unknown): TimerIndex | null {
	if (!(isRecord(value) && Array.isArray(value.missions))) {
		return null;
	}
	return {
		missions: list(value.missions, parseMissionSummary),
		seasonId: text(value.seasonId) ?? "",
	};
}

const FEED_KINDS: readonly TimerFeedKind[] = [
	"record",
	"season-record",
	"first-clear",
];

function parseFeedEntry(value: unknown): TimerFeedEntry | null {
	if (!isRecord(value)) {
		return null;
	}
	const runId = text(value.runId);
	const missionId = text(value.missionId);
	const timeMs = whole(value.timeMs);
	const finishedAt = date(value.finishedAt);
	if (!(runId && missionId && timeMs && finishedAt)) {
		return null;
	}
	const gainMs = whole(value.gainMs);
	return {
		category: category(value.category),
		finishedAt,
		gainMs: gainMs && gainMs > 0 ? gainMs : null,
		kind: FEED_KINDS.find((kind) => kind === value.kind) ?? "record",
		missionId,
		runId,
		squad: squad(value.squad),
		timeMs,
		title: text(value.title) ?? missionId,
		track: track(value.track),
	};
}

export function parseTimerFeed(value: unknown): TimerFeedEntry[] | null {
	if (!(isRecord(value) && Array.isArray(value.entries))) {
		return null;
	}
	return list(value.entries, parseFeedEntry);
}

function parseRankingRow(value: unknown): TimerRankingRow | null {
	if (!isRecord(value)) {
		return null;
	}
	const steamId = text(value.steamId);
	const rank = place(value.place);
	if (!(steamId && rank)) {
		return null;
	}
	return {
		displayName: text(value.displayName) ?? "Mercenary",
		place: rank,
		points: whole(value.points) ?? 0,
		records: whole(value.records) ?? 0,
		runs: whole(value.runs) ?? 0,
		steamId,
		tierId: text(value.tierId) ?? "normal",
	};
}

export function parseTimerRanking(value: unknown): TimerRanking | null {
	if (!(isRecord(value) && Array.isArray(value.rows))) {
		return null;
	}
	const rows = list(value.rows, parseRankingRow);
	return {
		period: text(value.period) ?? TIMER_ALL_TIME,
		ranked: Math.max(whole(value.ranked) ?? 0, rows.length),
		rows,
		you: parseRankingRow(value.you),
	};
}

function parsePersonalBest(value: unknown): TimerPersonalBest | null {
	if (!isRecord(value)) {
		return null;
	}
	const missionId = text(value.missionId);
	const runId = text(value.runId);
	const timeMs = whole(value.timeMs);
	if (!(missionId && runId && timeMs)) {
		return null;
	}
	const seasonBestMs = whole(value.seasonBestMs);
	return {
		bestSegmentsMs: times(value.bestSegmentsMs),
		category: category(value.category),
		finishedAt: date(value.finishedAt) ?? new Date(0).toISOString(),
		finishers: whole(value.finishers) ?? 0,
		missionId,
		place: place(value.place) ?? 0,
		points: whole(value.points) ?? 0,
		runId,
		seasonBestMs: seasonBestMs && seasonBestMs > 0 ? seasonBestMs : null,
		splitsMs: times(value.splitsMs),
		timeMs,
		title: text(value.title) ?? missionId,
		track: track(value.track),
	};
}

export function parseTimerPlayer(value: unknown): TimerPlayer | null {
	if (!isRecord(value)) {
		return null;
	}
	const steamId = text(value.steamId);
	if (!steamId) {
		return null;
	}
	return {
		displayName: text(value.displayName) ?? "Mercenary",
		personalBests: list(value.personalBests, parsePersonalBest),
		ranking: parseRankingRow(value.ranking),
		seasonRanking: parseRankingRow(value.seasonRanking),
		steamId,
	};
}

export function parseTimerRun(value: unknown): TimerRunDetail | null {
	if (!isRecord(value)) {
		return null;
	}
	const runId = text(value.runId);
	const missionId = text(value.missionId);
	const timeMs = whole(value.timeMs);
	if (!(runId && missionId && timeMs)) {
		return null;
	}
	return {
		category: category(value.category),
		finishedAt: date(value.finishedAt) ?? new Date(0).toISOString(),
		mapId: text(value.mapId) ?? "",
		missionId,
		place: place(value.place),
		record: parseBoardRow(value.record),
		runId,
		seasonId: text(value.seasonId) ?? "",
		splitsMs: times(value.splitsMs),
		squad: squad(value.squad),
		startWave: place(value.startWave) ?? 1,
		timeMs,
		title: text(value.title) ?? missionId,
		track: track(value.track),
	};
}

/* ------------------------------------------------------------------------ */
/* Addresses                                                                 */
/* ------------------------------------------------------------------------ */

export const RECORDS_VIEWS = ["missions", "ranking", "recent"] as const;
export type RecordsHubView = (typeof RECORDS_VIEWS)[number];

export type RecordsRoute =
	| {
			kind: "hub";
			period: string;
			track: TimerTrack | null;
			view: RecordsHubView;
	  }
	| {
			category: TimerCategory;
			kind: "board";
			missionId: string;
			page: number;
			period: string;
			track: TimerTrack;
	  }
	| { kind: "run"; runId: string }
	| { kind: "player"; steamId: string }
	| { kind: "map"; mapId: string };

const TRAILING_SLASHES = /\/+$/;
const SEASON_PERIOD = /^season-(\d+)$/;

/** Rows on one page of a board. */
export const BOARD_PAGE_SIZE = 25;

function decode(part: string): string {
	try {
		return decodeURIComponent(part);
	} catch {
		return part;
	}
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
	if (first && first !== "run" && first !== "player" && first !== "map") {
		const page = Number(query.get("page"));
		return {
			category: category(query.get("category")),
			kind: "board",
			missionId: first,
			page: Number.isInteger(page) && page > 1 ? page : 1,
			period,
			track: track(query.get("track")),
		};
	}
	const view = RECORDS_VIEWS.find((entry) => entry === query.get("view"));
	const filter = query.get("track");
	return {
		kind: "hub",
		period,
		track: isTimerTrack(filter) ? filter : null,
		view: view ?? "missions",
	};
}

function withQuery(path: string, query: URLSearchParams): string {
	const rest = query.toString();
	return rest ? `${path}?${rest}` : path;
}

function hubHref(route: Extract<RecordsRoute, { kind: "hub" }>): string {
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

/* ------------------------------------------------------------------------ */
/* Words                                                                     */
/* ------------------------------------------------------------------------ */

/** "season-0" reads "Season 0"; "all" reads "All time". */
export function periodLabel(period: string): string {
	if (period === TIMER_ALL_TIME) {
		return "All time";
	}
	const match = period.match(SEASON_PERIOD);
	return match ? `Season ${match[1]}` : period;
}

export function tierById(tierId: string): TimerTier {
	return (
		TIMER_TIERS.find((tier) => tier.id === tierId) ??
		(TIMER_TIERS.at(-1) as TimerTier)
	);
}

/** Dark or light letters, whichever reads on the tier's colour. */
export function tierInk(color: string): string {
	const hex = color.replace("#", "");
	const [r, g, b] = [0, 2, 4].map(
		(start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255
	);
	const luminance = 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
	return luminance > 0.5 ? "#2a2725" : "#fff3e2";
}

/** "3 min ago", "5 h ago", "2 days ago", then the date. */
export function timeAgo(iso: string, now: number): string {
	const seconds = Math.max(0, (now - Date.parse(iso)) / 1000);
	if (seconds < 60) {
		return "Just now";
	}
	if (seconds < 3600) {
		return `${Math.floor(seconds / 60)} min ago`;
	}
	if (seconds < 86_400) {
		return `${Math.floor(seconds / 3600)} h ago`;
	}
	const days = Math.floor(seconds / 86_400);
	if (days < 14) {
		return days === 1 ? "Yesterday" : `${days} days ago`;
	}
	return formatRunDate(iso);
}

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	year: "numeric",
});

/** "12 Nov 2026". */
export function formatRunDate(iso: string): string {
	return dateFormatter.format(new Date(iso));
}

/** "1st", "2nd", "3rd", "11th". */
export function ordinal(value: number): string {
	const tens = value % 100;
	if (tens >= 11 && tens <= 13) {
		return `${value}th`;
	}
	switch (value % 10) {
		case 1:
			return `${value}st`;
		case 2:
			return `${value}nd`;
		case 3:
			return `${value}rd`;
		default:
			return `${value}th`;
	}
}

/** Names of the mercs who played the whole run, then the late ones. */
export function squadNames(members: readonly TimerSquadMember[]): string {
	const names = members
		.filter((member) => member.fromStart)
		.map((member) => member.displayName);
	return names.length > 0 ? names.join(", ") : "Unknown squad";
}
