import {
	COUNTRY_HIDDEN,
	type CountrySetting,
	countryCodeOf,
	type MyCountryAnswer,
	myCountryAnswer,
	resolveCountry,
	STEAM_COUNTRY_TTL_MS,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { Database } from "./services/database";

// A merc's country for the leaderboards (rules in game-data country-boards.ts).
//
// - `renown_player_countries` keeps one document per merc, keyed by Steam id:
//   `site` (the code they picked on the site, or "hidden"), `steam` (the
//   code on their Steam profile, read at most once a day) and `country`, the
//   one they show, kept so a country filter is one indexed read.
// - Only 2-letter codes are kept. No IP address is read, sent or stored.
// - "hidden" leaves the merc out of every country view and takes their flag
//   off every board. Public answers carry the shown code only, never where
//   it came from.

export const PLAYER_COUNTRIES = "renown_player_countries";

/** Most mercs one country filter reads. */
export const COUNTRY_MERCS_LIMIT = 20_000;

const STEAM_ID = /^[0-9]{17}$/;

export interface StoredPlayerCountry {
	/** The Steam id. */
	_id: string;
	/** What the merc shows: `site`, else `steam`; null when hidden or none. */
	country: string | null;
	site?: string | null;
	steam?: string | null;
	steamCheckedAt?: Date;
	updatedAt: Date;
}

function collection(db: Db) {
	return db.collection<StoredPlayerCountry>(PLAYER_COUNTRIES);
}

/** The shown country of each merc that has one. Hidden mercs are left out. */
export async function readCountries(
	db: Db,
	steamIds: readonly string[]
): Promise<Map<string, string>> {
	const ids = [...new Set(steamIds.filter((id) => STEAM_ID.test(id)))];
	if (ids.length === 0) {
		return new Map();
	}
	const rows = await collection(db)
		.find({ _id: { $in: ids } }, { projection: { site: 1, steam: 1 } })
		.toArray();
	const found = new Map<string, string>();
	for (const row of rows) {
		const code = resolveCountry(row);
		if (code) {
			found.set(row._id, code);
		}
	}
	return found;
}

/** The Steam ids of every merc who shows this country. */
export async function mercsOfCountry(db: Db, code: string): Promise<string[]> {
	const rows = await collection(db)
		.find({ country: code }, { projection: { _id: 1, site: 1, steam: 1 } })
		.limit(COUNTRY_MERCS_LIMIT)
		.toArray();
	// The stored `country` is a copy; the rules decide.
	return rows
		.filter((row) => resolveCountry(row) === code)
		.map((row) => row._id);
}

/**
 * Gives every entry its merc's country: the code, or null when the merc hid
 * it, has none, or the entry names no merc.
 */
export async function withCountries<T extends { steamId?: string | null }>(
	db: Db,
	entries: readonly T[]
): Promise<(T & { country: string | null })[]> {
	const countries = await readCountries(
		db,
		entries.flatMap((entry) => (entry.steamId ? [entry.steamId] : []))
	);
	return entries.map((entry) => ({
		...entry,
		country: entry.steamId ? (countries.get(entry.steamId) ?? null) : null,
	}));
}

export async function readMyCountry(
	db: Db,
	steamId: string
): Promise<MyCountryAnswer> {
	return myCountryAnswer(await collection(db).findOne({ _id: steamId }));
}

/** Saves the merc's own choice: a code, "hidden", or null for Steam's. */
export async function writeMyCountry(
	db: Db,
	steamId: string,
	setting: CountrySetting,
	now: Date
): Promise<MyCountryAnswer> {
	const site =
		setting === COUNTRY_HIDDEN ? COUNTRY_HIDDEN : countryCodeOf(setting);
	const stored = await collection(db).findOne({ _id: steamId });
	const country = resolveCountry({ site, steam: stored?.steam });
	await collection(db).updateOne(
		{ _id: steamId },
		{ $set: { country, site, updatedAt: now } },
		{ upsert: true }
	);
	return myCountryAnswer({ site, steam: stored?.steam });
}

/** True when the Steam profile country was read less than a day ago. */
export function steamCountryIsFresh(
	row: Pick<StoredPlayerCountry, "steamCheckedAt"> | null | undefined,
	now: Date
): boolean {
	const at = row?.steamCheckedAt;
	if (!(at instanceof Date)) {
		return false;
	}
	const age = now.getTime() - at.getTime();
	return age >= 0 && age < STEAM_COUNTRY_TTL_MS;
}

/**
 * Steam profile countries, by Steam id; null when Steam could not be asked.
 * An id Steam answered for without a country maps to null.
 */
export type SteamCountryReader = (
	steamIds: readonly string[]
) => Promise<ReadonlyMap<string, string | null> | null>;

/** Seen this process, so a sync reads the database at most once a day per merc. */
const checkedAt = new Map<string, number>();
const CHECKED_MEMORY = 50_000;
/** After a failed Steam read, the next try waits this long. */
const RETRY_MS = 3_600_000;

/**
 * Reads the Steam profile country of the mercs not read in the last day
 * (100 at most per call) and keeps it. A failed read changes nothing.
 */
export async function refreshSteamCountries(
	db: Db,
	steamIds: readonly string[],
	now: Date,
	read: SteamCountryReader
): Promise<number> {
	const ids = [...new Set(steamIds.filter((id) => STEAM_ID.test(id)))].filter(
		(id) => {
			const at = checkedAt.get(id);
			return (
				at === undefined ||
				now.getTime() - at >= STEAM_COUNTRY_TTL_MS ||
				now.getTime() < at
			);
		}
	);
	if (ids.length === 0) {
		return 0;
	}
	const rows = await collection(db)
		.find({ _id: { $in: ids } }, { projection: { site: 1, steamCheckedAt: 1 } })
		.toArray();
	const known = new Map(rows.map((row) => [row._id, row]));
	const stale = ids
		.filter((id) => !steamCountryIsFresh(known.get(id), now))
		.slice(0, 100);
	if (checkedAt.size > CHECKED_MEMORY) {
		checkedAt.clear();
	}
	// A fresh row is remembered from when Steam was read, not from now, so the
	// next read still comes a day after the last one.
	for (const id of ids) {
		const readAt = known.get(id)?.steamCheckedAt;
		if (!stale.includes(id) && readAt instanceof Date) {
			checkedAt.set(id, readAt.getTime());
		}
	}
	if (stale.length === 0) {
		return 0;
	}
	const answer = await read(stale);
	if (!answer) {
		// Steam could not be asked (or no key is set): try again in an hour.
		for (const id of stale) {
			checkedAt.set(id, now.getTime() - STEAM_COUNTRY_TTL_MS + RETRY_MS);
		}
		return 0;
	}
	for (const id of stale) {
		const steam = countryCodeOf(answer.get(id));
		await collection(db).updateOne(
			{ _id: id },
			{
				$set: {
					country: resolveCountry({ site: known.get(id)?.site, steam }),
					steam,
					steamCheckedAt: now,
					updatedAt: now,
				},
			},
			{ upsert: true }
		);
		checkedAt.set(id, now.getTime());
	}
	return stale.length;
}

/** Forgets which mercs were checked this process. For tests. */
export function forgetCountryChecks(): void {
	checkedAt.clear();
}

export const ensureCountryIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run((db) => collection(db).createIndex({ country: 1 }))
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the country indexes")
			),
			Effect.orElseSucceed(() => "")
		);
});
