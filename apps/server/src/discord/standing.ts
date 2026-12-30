import {
	getCasualProgression,
	isCurrentSeasonProgress,
} from "@renown/game-data";
import type { MercStanding } from "discord/source-mercs";
import type { Db } from "mongodb";

import { readCountries } from "../country-store";
import { latestServerProgress } from "../progress-reads";
import { findAccountNameOfSteamId } from "../steam-account";
import { readSummaries } from "../steam-friends";

// One merc's standing on the two level boards (renown_leaderboard_entries,
// written by every progress sync): their levels, their places and the country
// they show. The public boards show only the top 50; a place here counts
// everyone above, so a merc further down still learns where they stand.
// Mercs on the same value share the place.
//
// The levels shown are the ones the site shows (header and service record):
// from the merc's progress merged across their game servers
// (progress-reads.ts), not from one server's board row (#15, #58). The name
// is the merc's Steam name, as on the public boards, not the "Steam 123456"
// stand-in a sync writes.

const ENTRIES = "renown_leaderboard_entries";

interface StoredLevelEntry {
	displayName?: unknown;
	steamId?: unknown;
	value?: unknown;
}

const GLOBAL = { mapId: "global", mode: "global" } as const;

function level(entry: StoredLevelEntry | null): number | null {
	return typeof entry?.value === "number" && Number.isFinite(entry.value)
		? Math.max(0, Math.trunc(entry.value))
		: null;
}

function xpOf(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

async function placeOf(
	db: Db,
	filter: Readonly<Record<string, unknown>>,
	value: number | null
): Promise<number | null> {
	if (value === null) {
		return null;
	}
	const above = await db
		.collection(ENTRIES)
		.countDocuments({ ...filter, value: { $gt: value } });
	return above + 1;
}

/**
 * A merc Renown knows (on a level board, with progress, or signed in to the
 * site), with their standing; null for a Steam account Renown has never seen.
 * Steam has a name for every account, so its name never makes a merc known.
 * `seasonNumber` is the season the season board holds, or null when it keeps
 * every season.
 */
export async function readStanding(
	db: Db,
	steamId: string,
	seasonNumber: number | null
): Promise<MercStanding | null> {
	const career = { ...GLOBAL, scope: "career" };
	const season = {
		...GLOBAL,
		scope: "season",
		...(seasonNumber === null ? {} : { seasonNumber }),
	};
	const [careerEntry, seasonEntry, accountName, countries, progress, steam] =
		await Promise.all([
			db.collection<StoredLevelEntry>(ENTRIES).findOne({ ...career, steamId }),
			db.collection<StoredLevelEntry>(ENTRIES).findOne({ ...season, steamId }),
			findAccountNameOfSteamId(db, steamId),
			readCountries(db, [steamId]),
			latestServerProgress(db, steamId, seasonNumber).catch(() => undefined),
			readSummaries([steamId], Date.now()).catch(() => undefined),
		]);
	if (!(careerEntry || seasonEntry || accountName || progress)) {
		return null;
	}
	const boardName =
		typeof careerEntry?.displayName === "string" &&
		careerEntry.displayName.trim() &&
		careerEntry.displayName !== `Steam ${steamId.slice(-6)}`
			? careerEntry.displayName
			: null;
	const stand =
		typeof careerEntry?.displayName === "string" &&
		careerEntry.displayName.trim()
			? careerEntry.displayName
			: null;
	const displayName =
		steam?.get(steamId)?.displayName ?? boardName ?? accountName ?? stand;
	if (!displayName) {
		return null;
	}
	const careerLevel = progress
		? getCasualProgression(xpOf(progress.xp?.career)).level
		: level(careerEntry);
	const seasonLevel =
		progress &&
		(seasonNumber === null ||
			isCurrentSeasonProgress(progress.seasonNumber, seasonNumber))
			? getCasualProgression(xpOf(progress.xp?.season)).level
			: level(seasonEntry);
	const [careerPlace, seasonPlace] = await Promise.all([
		placeOf(db, career, level(careerEntry)),
		placeOf(db, season, level(seasonEntry)),
	]);
	return {
		careerLevel,
		careerPlace,
		country: countries.get(steamId) ?? null,
		displayName,
		seasonLevel,
		seasonPlace,
		steamId,
	};
}
