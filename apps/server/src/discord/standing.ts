import type { MercStanding } from "discord/source-mercs";
import type { Db } from "mongodb";

import { readCountries } from "../country-store";
import { findAccountNameOfSteamId } from "../steam-account";

// One merc's standing on the two level boards (renown_leaderboard_entries,
// written by every progress sync): their levels, their places and the country
// they show. The public boards show only the top 50; a place here counts
// everyone above, so a merc further down still learns where they stand.
// Mercs on the same value share the place.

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
 * A merc Renown knows (on the career board, or signed in to the site), with
 * their standing; null for a Steam account Renown has never seen.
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
	const [careerEntry, seasonEntry, accountName, countries] = await Promise.all([
		db.collection<StoredLevelEntry>(ENTRIES).findOne({ ...career, steamId }),
		db.collection<StoredLevelEntry>(ENTRIES).findOne({ ...season, steamId }),
		findAccountNameOfSteamId(db, steamId),
		readCountries(db, [steamId]),
	]);
	const boardName =
		typeof careerEntry?.displayName === "string" &&
		careerEntry.displayName.trim()
			? careerEntry.displayName
			: null;
	const displayName = boardName ?? accountName;
	if (!displayName) {
		return null;
	}
	const careerLevel = level(careerEntry);
	const seasonLevel = level(seasonEntry);
	const [careerPlace, seasonPlace] = await Promise.all([
		placeOf(db, career, careerLevel),
		placeOf(db, season, seasonLevel),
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
