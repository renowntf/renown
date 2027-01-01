import type {
	LeaderboardEntry,
	LeaderboardSnapshot,
	RenownAdminConfig,
} from "@renown/game-data";
import {
	DEFAULT_LEADERBOARDS,
	effectiveTunables,
	getCasualProgression,
} from "@renown/game-data";
import { Clock, Effect } from "effect";

import {
	BOARD_SCAN_LIMIT,
	entriesWithCountries,
	firstPerMerc,
	LEADERBOARD_SIZE,
	type LeaderboardReadOptions,
	onlyFilter,
} from "./board-rows";
import { readRenownConfig } from "./config-store";
import { publicLeaderboardEntry, type StoredLeaderboardEntry } from "./domain";
import { orDefault } from "./lib/or-default";
import { readPlayerClasses } from "./player-class";
import { latestProgressOf, XP_FIELDS } from "./progress-reads";
import type { LeaderboardScope } from "./schemas";
import { Database } from "./services/database";
import { withSteamNames } from "./steam-names";
import { seasonInForce } from "./tunables-store";

// The ranked boards of renown_leaderboard_entries, as the portal shows them.

/** How many places stand on a leaderboard's podium. */
export const PODIUM_PLACES = 3;

/**
 * The season the season board holds, or null when it keeps every season
 * (Admin's seasons.resetLeaderboard off).
 */
export function seasonBoardNumber(
	config: RenownAdminConfig,
	now: Date
): number | null {
	return effectiveTunables(config).seasons.resetLeaderboard
		? seasonInForce(config, now).number
		: null;
}

/** The stand-in rows a board shows while nobody has a record on it. */
function defaultBoard(scope: LeaderboardScope): readonly LeaderboardEntry[] {
	return Object.hasOwn(DEFAULT_LEADERBOARDS, scope)
		? DEFAULT_LEADERBOARDS[scope as keyof LeaderboardSnapshot]
		: [];
}

/**
 * The top 50 of one leaderboard, or the defaults when it is empty. Every
 * entry carries its merc's country (country-store.ts).
 */
export const readLeaderboardEntries = Effect.fn("readLeaderboardEntries")(
	function* (
		scope: LeaderboardScope,
		filter: Readonly<Record<string, unknown>> = {},
		/** The season in force, when the caller already knows it; null for a
		 * board that keeps every season (Admin's seasons.resetLeaderboard off). */
		knownSeasonNumber?: number | null,
		options: LeaderboardReadOptions = {}
	) {
		if (options.only?.length === 0) {
			// A country or a region without mercs: nobody can be on the board.
			return [];
		}
		const database = yield* Database;
		// A map board is the Mission board of one map: each merc once, at
		// their fastest clear of any of its missions.
		const stored = scope === "map" ? "mission" : scope;
		const limit = options.limit ?? LEADERBOARD_SIZE;
		// A level board is ranked by the level and XP each merc has now, so its
		// places are cut after that: the stored rows cannot say who is on it.
		const levels = scope === "career" || scope === "season" ? scope : null;
		// A Mission record is a clear time, so the fastest one leads. Every
		// other scope ranks the highest value first. The older record wins a tie.
		const sortDirection = stored === "mission" ? 1 : -1;
		// The wave board is the deepest Expedition: a mission has a last wave.
		const modeFilter = scope === "wave" ? { mode: "expedition" } : {};
		// The season board holds only the season in force. Rows written before
		// seasons were numbered belong to Season 0.
		let seasonFilter = {};
		let season: number | null | undefined;
		if (scope === "season") {
			const current =
				knownSeasonNumber === undefined
					? seasonBoardNumber(
							yield* readRenownConfig,
							new Date(yield* Clock.currentTimeMillis)
						)
					: knownSeasonNumber;
			season = current;
			// With Admin's season reset of the board off, it keeps every season.
			seasonFilter =
				current === null
					? {}
					: { seasonNumber: current === 0 ? { $in: [0, null] } : current };
		}
		// Public portal data must still render while Mongo is unavailable.
		const entries = yield* database
			.run((db) =>
				db
					.collection<StoredLeaderboardEntry>("renown_leaderboard_entries")
					.find({
						scope: stored,
						...modeFilter,
						...filter,
						...seasonFilter,
						...onlyFilter(options),
					})
					.sort({ value: sortDirection, updatedAt: 1 })
					.limit(scope === "map" || levels ? BOARD_SCAN_LIMIT : limit)
					.toArray()
			)
			.pipe(
				Effect.map((rows) =>
					(scope === "map" ? firstPerMerc(rows).slice(0, limit) : rows).reduce<
						LeaderboardEntry[]
					>((result, row) => {
						const entry = publicLeaderboardEntry(row, result.length + 1);
						if (entry) {
							result.push(entry);
						}
						return result;
					}, [])
				),
				orDefault((): LeaderboardEntry[] => [])
			);
		if (entries.length === 0) {
			// A country view, a map board or a Nations read shows no stand-ins.
			return options.only || options.limit ? [] : defaultBoard(scope);
		}
		const ranked =
			levels && !options.limit
				? (yield* withLevelsNow(entries, levels, season)).slice(0, limit)
				: entries;
		// The places stand now; what is shown beside them is read side by side.
		const [named, classed, placed] = yield* Effect.all(
			[
				withSteamNames(ranked),
				withPodiumClasses(ranked),
				entriesWithCountries(ranked),
			],
			{ concurrency: "unbounded" }
		);
		const shown = placed.map((entry, index) => {
			const classId = classed[index]?.classId;
			return {
				...entry,
				displayName: named[index]?.displayName ?? entry.displayName,
				...(classId === undefined ? {} : { classId }),
			};
		});
		// A Nations read takes every merc on the board, and only those with a
		// country count: their levels alone are read again.
		return levels && options.limit
			? yield* withLevelsNow(
					shown.filter((entry) => entry.country),
					levels,
					season
				)
			: shown;
	}
);

/**
 * The level boards with the level each merc has now. A board row is written by
 * a game server's sync, so XP earned on the site since then (daily duty,
 * community goals) is not in it yet, and the board would show another level
 * than the merc's profile (#133). On the same level the merc with more XP
 * ranks higher. A failed read leaves the board as it is.
 */
const withLevelsNow = Effect.fn("withLevelsNow")(function* (
	entries: readonly LeaderboardEntry[],
	scope: "career" | "season",
	season: number | null | undefined
) {
	const database = yield* Database;
	const progress = yield* database
		.run((db) =>
			latestProgressOf(
				db,
				entries.flatMap((entry) => (entry.steamId ? [entry.steamId] : [])),
				season,
				XP_FIELDS
			)
		)
		.pipe(orDefault(() => null));
	if (!progress) {
		return [...entries];
	}
	return entries
		.map((entry) => {
			const now = entry.steamId ? progress.get(entry.steamId) : undefined;
			const counts =
				scope === "career" ||
				season === null ||
				(now?.seasonNumber ?? 0) === season;
			const xp = counts ? now?.xp?.[scope] : undefined;
			return typeof xp === "number"
				? {
						entry: {
							...entry,
							value: Math.max(entry.value, getCasualProgression(xp).level),
						},
						xp,
					}
				: { entry, xp: 0 };
		})
		.sort((a, b) => b.entry.value - a.entry.value || b.xp - a.xp)
		.map(({ entry }, index) => ({ ...entry, rank: index + 1 }));
});

/**
 * Gives the podium places their merc's class, so the site can stand each one
 * there as their own merc. A failed read leaves the classes off, never the
 * board.
 */
const withPodiumClasses = Effect.fn("withPodiumClasses")(function* (
	entries: LeaderboardEntry[]
) {
	const podium = entries.slice(0, PODIUM_PLACES);
	const steamIds = podium.flatMap((entry) =>
		entry.steamId ? [entry.steamId] : []
	);
	if (steamIds.length === 0) {
		return entries;
	}
	const database = yield* Database;
	const classes = yield* database
		.run((db) => readPlayerClasses(db, steamIds))
		.pipe(orDefault(() => null));
	if (!classes) {
		return entries;
	}
	return entries.map((entry, index) =>
		index < PODIUM_PLACES
			? {
					...entry,
					classId: entry.steamId ? (classes.get(entry.steamId) ?? null) : null,
				}
			: entry
	);
});
