import {
	NATION_MIN_MERCS,
	NATION_TOP_MERCS,
	type NationBoardEntry,
	type NationScoreRule,
	type NationsAnswer,
	nationCandidates,
	onlyCountry,
	rankNations,
	TIMER_ALL_TIME,
	type TimerBoard,
	type TimerCategory,
	type TimerRanking,
	type TimerTrack,
} from "@renown/game-data";
import { Effect } from "effect";

import { BOARD_SCAN_LIMIT, entriesWithCountries } from "./board-rows";
import { mercsOfCountry, readCountries } from "./country-store";
import type { ApiError } from "./errors";
import { type AppServices, orUnavailable, refuse } from "./http";
import { orDefault } from "./lib/or-default";
import { Database } from "./services/database";
import { readLeaderboardEntries } from "./store";
import { readBoard } from "./timer-boards";
import { readRankingRows } from "./timer-ranking";

// The country filter and the Nations board, once for every board.
//
// A board takes a country filter in two steps:
//   1. `countryMercs(country)` gives the Steam ids of that country's mercs.
//      The board reader keeps only them BEFORE it cuts to its top 50
//      (readLeaderboardEntries `only`, readTimerBoard and readTimerRanking
//      `only`), so the answer is that country's own top 50.
//   2. `countryView(entries, country)` gives every entry its `country` and,
//      with a filter, keeps that country's entries ranked again from 1. It
//      is safe on any board, also one that cannot take step 1.
// A board joins the Nations board with one entry in `NATION_SOURCES`: how to
// read every merc on it and which score rule it uses (country-boards.ts).

const UNAVAILABLE = "Country boards are not available right now";

/** The Steam ids of one country's mercs, or undefined without a filter. */
export const countryMercs = Effect.fn("countryMercs")(function* (
	country: string | undefined
) {
	if (!country) {
		return undefined;
	}
	const database = yield* Database;
	return yield* database
		.run((db) => mercsOfCountry(db, country))
		.pipe(orUnavailable(UNAVAILABLE));
});

/** Every entry with its country; with a filter, only that country's. */
export function countryView<
	T extends { country?: string | null; rank: number; steamId?: string | null },
>(entries: readonly T[], country: string | undefined) {
	return Effect.gen(function* () {
		const shown = entries.every((entry) => entry.country !== undefined)
			? entries.map((entry) => ({ ...entry, country: entry.country ?? null }))
			: yield* entriesWithCountries(entries);
		return country ? onlyCountry(shown, country) : shown;
	});
}

/** A failed country read leaves the flags off, never the board. */
function countriesOf(steamIds: readonly string[]) {
	return Effect.gen(function* () {
		const database = yield* Database;
		return yield* database
			.run((db) => readCountries(db, steamIds))
			.pipe(orDefault(() => new Map<string, string>()));
	});
}

/** A timed board with every squad member's country. */
export function timerBoardWithCountries(board: TimerBoard) {
	return Effect.gen(function* () {
		const rows = board.you ? [...board.rows, board.you] : board.rows;
		const countries = yield* countriesOf(
			rows.flatMap((row) => row.squad.map((member) => member.steamId))
		);
		const withFlags = <R extends TimerBoard["rows"][number]>(row: R): R => ({
			...row,
			squad: row.squad.map((member) => ({
				...member,
				country: countries.get(member.steamId) ?? null,
			})),
		});
		return {
			...board,
			rows: board.rows.map(withFlags),
			you: board.you ? withFlags(board.you) : null,
		};
	});
}

/** The points ranking with every merc's country. */
export function timerRankingWithCountries(ranking: TimerRanking) {
	return Effect.gen(function* () {
		const rows = ranking.you ? [...ranking.rows, ranking.you] : ranking.rows;
		const countries = yield* countriesOf(rows.map((row) => row.steamId));
		const withFlag = <R extends TimerRanking["rows"][number]>(row: R): R => ({
			...row,
			country: countries.get(row.steamId) ?? null,
		});
		return {
			...ranking,
			rows: ranking.rows.map(withFlag),
			you: ranking.you ? withFlag(ranking.you) : null,
		};
	});
}

// The Nations board.

/** What a Nations query may name; each source reads what it needs. */
export interface NationQuery {
	category?: string;
	map?: string;
	mission?: string;
	mode?: string;
	period?: string;
	track?: string;
}

export interface NationSource {
	read: (
		query: NationQuery
	) => Effect.Effect<readonly NationBoardEntry[], ApiError, AppServices>;
	rule: NationScoreRule;
}

/** Every merc on a leaderboard of `renown_leaderboard_entries`. */
function storedBoard(scope: "career" | "season" | "wave" | "mission" | "map") {
	return (query: NationQuery) =>
		Effect.gen(function* () {
			if (scope === "map" && !query.map) {
				return yield* refuse(400, "A map board needs a map");
			}
			const filter: Record<string, string> = {};
			if (query.map && (scope === "mission" || scope === "map")) {
				filter.mapId = query.map;
			}
			if (query.mode && scope === "mission") {
				filter.mode = query.mode;
			}
			const entries = yield* readLeaderboardEntries(scope, filter, undefined, {
				limit: BOARD_SCAN_LIMIT,
			});
			// A clear time scores against the record of its own map and mode.
			return entries.map(
				(entry): NationBoardEntry => ({
					...entry,
					group: scope === "map" ? entry.mapId : `${entry.mapId}:${entry.mode}`,
				})
			);
		});
}

/** Every merc with a personal best on one timed board, at its points. */
function timerBoard(query: NationQuery) {
	return Effect.gen(function* () {
		if (!(query.mission && query.track)) {
			return yield* refuse(400, "A timed board needs a mission and a track");
		}
		const database = yield* Database;
		const board = yield* database
			.run((db) =>
				readBoard(db, {
					category: (query.category ?? "any") as TimerCategory,
					missionId: query.mission as string,
					period: query.period ?? TIMER_ALL_TIME,
					track: query.track as TimerTrack,
				})
			)
			.pipe(orUnavailable(UNAVAILABLE));
		const entries = board.runs.flatMap((run) =>
			run.members.map((member) => ({
				displayName: member.displayName,
				points: run.points,
				steamId: member.steamId,
				unit: "ms",
				value: run.timeMs,
			}))
		);
		return yield* entriesWithCountries(entries);
	});
}

/** Every merc of the timed-run points ranking. */
function timerPoints(query: NationQuery) {
	return Effect.gen(function* () {
		const database = yield* Database;
		const rows = yield* database
			.run((db) => readRankingRows(db, query.period ?? TIMER_ALL_TIME))
			.pipe(orUnavailable(UNAVAILABLE));
		return yield* entriesWithCountries(
			rows.map((row) => ({
				displayName: row.displayName,
				points: row.points,
				steamId: row.steamId,
				unit: "points",
				value: row.points,
			}))
		);
	});
}

/**
 * The boards the Nations board ranks, by scope. A new board joins with one
 * entry here.
 */
export const NATION_SOURCES: Record<string, NationSource> = {
	career: { read: storedBoard("career"), rule: "value" },
	map: { read: storedBoard("map"), rule: "pace" },
	mission: { read: storedBoard("mission"), rule: "pace" },
	points: { read: timerPoints, rule: "points" },
	season: { read: storedBoard("season"), rule: "value" },
	timer: { read: timerBoard, rule: "points" },
	wave: { read: storedBoard("wave"), rule: "value" },
};

export function isNationScope(scope: unknown): scope is string {
	return typeof scope === "string" && Object.hasOwn(NATION_SOURCES, scope);
}

/** One board's countries, ranked by their best mercs. */
export const readNations = Effect.fn("readNations")(function* (
	scope: string,
	query: NationQuery
) {
	const source = NATION_SOURCES[scope];
	if (!source) {
		return yield* refuse(400, "Unknown leaderboard");
	}
	const entries = yield* source.read(query);
	const answer: NationsAnswer = {
		minMercs: NATION_MIN_MERCS,
		nations: rankNations(nationCandidates(entries, source.rule)),
		scope,
		scoreRule: source.rule,
		topMercs: NATION_TOP_MERCS,
	};
	return answer;
});
