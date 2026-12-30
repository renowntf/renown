import {
	addWeaponCounts,
	clampWeaponCounts,
	WEAPON_COUNTERS,
	WEAPON_JOB_COUNTERS,
	WEAPON_NEWS_MAX,
	WEAPON_REPORT_MAX_WEAPONS,
	type WeaponCarried,
	type WeaponCarriedEntry,
	type WeaponCounter,
	type WeaponCounts,
	type WeaponCountsById,
	type WeaponKeptRanks,
	type WeaponMasteryProgress,
	type WeaponStrike,
	DEFAULT_TUNABLES,
	type TunableValues,
	weaponCarriedWith,
	weaponForDefindex,
	weaponMasteryDefinition,
	weaponMasterySnapshotWith,
	weaponRanksBeforeWith,
	weaponRanksHeld,
	weaponStrikeWith,
	withKeptWeaponRanks,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Collection, Db } from "mongodb";

import { claimOnce, upsertOnce } from "./lib/mongo-once";
import { isRecord } from "./lib/stored-values";
import { Database } from "./services/database";

// Weapon mastery: five ranks on every TF2 weapon (see `@renown/game-data`
// weapon-mastery.ts). It does not use contracts: the game server counts a
// few things per merc and weapon defindex, reports what grew since its last
// report, and the API keeps the lifetime totals and works the ranks out.
//
// - `renown_weapon_reports` holds one document per counted report, keyed
//   serverId:reportId, so a report sent twice is counted once. The answer is
//   kept on it, so a retry after a lost answer gets the same news. The rows
//   expire after 14 days.
// - `renown_weapon_mastery` holds one document per merc, keyed by Steam ID:
//   the lifetime counts by weapon id, and `paid`, every rank key a game
//   server was told to pay. A key is added to `paid` in the same write that
//   hands it out, so a rank is paid at most once, also when two servers
//   report at once. Seasons do not reset any of it, like class mastery.
//   `carried` is what the merc's items earned under the older rules
//   (game-data weapon-carried.ts). It is worked out on every read until the
//   first report of a game server that counts the items' own jobs, and kept
//   from then on. `keptRanks` is the rank the merc had on each weapon when
//   the goals went up (game-data weapon-kept.ts), kept from their first
//   report after that: a higher goal never takes a rank back.

export const WEAPON_REPORTS = "renown_weapon_reports";
export const WEAPON_MASTERY_COLLECTION = "renown_weapon_mastery";

/** How long a report row keeps a repeated report from counting again. */
const REPORT_TTL_SECONDS = 14 * 24 * 60 * 60;

export interface StoredWeaponReport {
	_id: string;
	createdAt: Date;
	/** The answer, once the report is counted. */
	news?: WeaponReportNews[];
}

export interface StoredWeaponMastery {
	/** The Steam ID. */
	_id: string;
	/** What older rules earned, once put on record; see carriedOf. */
	carried?: WeaponCarried | null;
	counts: Record<string, Partial<Record<WeaponCounter, number>>>;
	createdAt: Date;
	/** Ranks reached before the goals went up; see keptRanksOf. */
	keptRanks?: WeaponKeptRanks | null;
	paid: string[];
	steamId: string;
	updatedAt: Date;
}

/** One merc's part of a report, before it is folded and cleaned. */
export interface WeaponReportPlayer {
	steamId: string;
	weapons: readonly ({ defindex: number } & Record<string, unknown>)[];
}

export interface WeaponReportNews {
	steamId: string;
	strikes: WeaponStrike[];
}

/**
 * One merc's counts by weapon id: each defindex folded to its weapon
 * (unknown ones dropped), each entry cut to the caps, entries of the same
 * weapon added and cut again, at most `WEAPON_REPORT_MAX_WEAPONS` weapons.
 */
export function foldWeaponReport(
	weapons: WeaponReportPlayer["weapons"]
): Map<string, WeaponCounts> {
	const folded = new Map<string, WeaponCounts>();
	for (const entry of weapons) {
		const weapon = weaponForDefindex(entry.defindex);
		if (!weapon) {
			continue;
		}
		const counts = clampWeaponCounts(entry);
		if (Object.keys(counts).length === 0) {
			continue;
		}
		const seen = folded.get(weapon.id);
		if (!seen && folded.size >= WEAPON_REPORT_MAX_WEAPONS) {
			continue;
		}
		folded.set(
			weapon.id,
			seen ? clampWeaponCounts(addWeaponCounts(seen, counts)) : counts
		);
	}
	return folded;
}

/** The stored counts, read defensively: unknown weapons and bad numbers go. */
export function countsOf(doc: unknown): WeaponCountsById {
	const stored = isRecord(doc) ? doc.counts : undefined;
	const out: Record<string, WeaponCounts> = {};
	if (!isRecord(stored)) {
		return out;
	}
	for (const [id, counts] of Object.entries(stored)) {
		if (!(weaponMasteryDefinition(id) && isRecord(counts))) {
			continue;
		}
		const clean: Partial<Record<WeaponCounter, number>> = {};
		for (const counter of WEAPON_COUNTERS) {
			const value = counts[counter];
			if (typeof value === "number" && Number.isFinite(value) && value > 0) {
				clean[counter] = Math.floor(value);
			}
		}
		out[id] = clean;
	}
	return out;
}

function amountOf(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) && value > 0
		? Math.floor(value)
		: 0;
}

/**
 * What a merc's items earned under the older rules: as it was put on record,
 * or worked out from the counts and paid ranks while it is not.
 */
export function carriedOf(
	doc: unknown,
	values: TunableValues = DEFAULT_TUNABLES
): WeaponCarried {
	const stored = isRecord(doc) ? doc.carried : undefined;
	if (!isRecord(stored)) {
		return weaponCarriedWith(countsOf(doc), paidOf(doc), values);
	}
	const out: Record<string, WeaponCarriedEntry> = {};
	for (const [id, entry] of Object.entries(stored)) {
		if (weaponMasteryDefinition(id) && isRecord(entry)) {
			out[id] = {
				steps: Array.isArray(entry.steps) ? entry.steps.map(amountOf) : [],
				strange: amountOf(entry.strange),
			};
		}
	}
	return out;
}

/** A merc's lifetime counts by weapon id, and what older rules earned. */
export async function readWeaponCounts(
	db: Db,
	steamId: string
): Promise<{ carried: WeaponCarried; counts: WeaponCountsById }> {
	const doc = await db
		.collection<StoredWeaponMastery>(WEAPON_MASTERY_COLLECTION)
		.findOne({ _id: steamId });
	return { carried: carriedOf(doc), counts: countsOf(doc) };
}

function paidOf(doc: unknown): string[] {
	const paid = isRecord(doc) ? doc.paid : undefined;
	return Array.isArray(paid)
		? paid.filter((key): key is string => typeof key === "string")
		: [];
}

/**
 * The rank a merc had on each weapon when the goals went up: as it was put
 * on record, or worked out from the goals before while it is not.
 */
function keptRanksOf(doc: unknown, values: TunableValues): WeaponKeptRanks {
	const stored = isRecord(doc) ? doc.keptRanks : undefined;
	if (isRecord(stored)) {
		return Object.fromEntries(
			Object.entries(stored).map(([id, rank]) => [id, amountOf(rank)])
		);
	}
	const carried =
		isRecord(doc) && isRecord(doc.carried) ? carriedOf(doc, values) : null;
	return weaponRanksBeforeWith(countsOf(doc), paidOf(doc), carried, values);
}

/** Where a merc stands on each weapon, with every rank they earned. */
function standingOf(doc: unknown, values: TunableValues) {
	return weaponMasterySnapshotWith(
		countsOf(doc),
		values,
		withKeptWeaponRanks(
			carriedOf(doc, values),
			keptRanksOf(doc, values),
			paidOf(doc)
		)
	);
}

/** The rank a key is announced in: weapon ranks by rank, the rest last. */
function newsOrder(key: string): number {
	const parts = key.split(":");
	return parts[0] === "weapon" ? Number(parts[2]) : 6;
}

/**
 * Puts on record, once, what a merc earned under older rules, before new
 * counts are added: the ranks from before the goals went up, and from a game
 * server that counts the items' jobs also what those items carried. From
 * there on their steps only move by the jobs the game server counts.
 */
async function keepEarned(
	collection: Collection<StoredWeaponMastery>,
	steamId: string,
	values: TunableValues,
	countsJobs: boolean
): Promise<void> {
	const doc = await collection.findOne({ _id: steamId });
	if (!doc) {
		return;
	}
	// The ranks first: they are read from what is carried in the older goals.
	if (!isRecord(doc.keptRanks)) {
		await collection.updateOne(
			{ _id: steamId, keptRanks: null },
			{ $set: { keptRanks: keptRanksOf(doc, values) } }
		);
	}
	if (countsJobs && !isRecord(doc.carried)) {
		await collection.updateOne(
			{ _id: steamId, carried: null },
			{ $set: { carried: carriedOf(doc, values) } }
		);
	}
}

/**
 * Adds one merc's counts and hands out the ranks no game server was told to
 * pay yet: at most `WEAPON_NEWS_MAX`, lower ranks first. The game server
 * that gets a rank here pays its XP; no later report gets it.
 */
async function countMerc(
	db: Db,
	steamId: string,
	counts: ReadonlyMap<string, WeaponCounts>,
	now: Date,
	values: TunableValues,
	countsJobs: boolean
): Promise<WeaponStrike[]> {
	const collection = db.collection<StoredWeaponMastery>(
		WEAPON_MASTERY_COLLECTION
	);
	const inc: Record<string, number> = {};
	for (const [id, weaponCounts] of counts) {
		for (const [counter, value] of Object.entries(weaponCounts)) {
			inc[`counts.${id}.${counter}`] = value;
		}
	}
	if (Object.keys(inc).length > 0) {
		await keepEarned(collection, steamId, values, countsJobs);
		await upsertOnce(() =>
			collection.updateOne(
				{ _id: steamId },
				{
					$inc: inc,
					$set: { updatedAt: now },
					$setOnInsert: {
						createdAt: now,
						// A new merc has nothing from before.
						keptRanks: {},
						paid: [],
						steamId,
						...(countsJobs ? { carried: {} } : {}),
					},
				},
				{ upsert: true }
			)
		);
	}
	const doc = await collection.findOne({ _id: steamId });
	if (!doc) {
		return [];
	}
	const paid = new Set(paidOf(doc));
	const waiting = weaponRanksHeld(standingOf(doc, values))
		.filter((key) => !paid.has(key))
		.map((key, index) => ({ index, key }))
		.sort((a, b) => newsOrder(a.key) - newsOrder(b.key) || a.index - b.index);
	const strikes: WeaponStrike[] = [];
	for (const { key } of waiting) {
		if (strikes.length >= WEAPON_NEWS_MAX) {
			break;
		}
		const news = weaponStrikeWith(key, values);
		if (!news) {
			continue;
		}
		// Only the write that adds the key hands the rank out.
		const claimed = await collection.updateOne(
			{ _id: steamId, paid: { $ne: key } },
			{ $addToSet: { paid: key } }
		);
		if (claimed.modifiedCount === 1) {
			strikes.push(news);
		}
	}
	return strikes;
}

/**
 * Counts a game server's report. A report whose id was already counted
 * changes nothing and answers the news it answered the first time (none
 * while the first is still being counted).
 */
export async function recordWeaponReport(
	db: Db,
	report: {
		/** How many counters the game server knows; older ones do not say. */
		counters?: number | undefined;
		players: readonly WeaponReportPlayer[];
		reportId: string;
		serverId: string;
	},
	now: Date,
	/** Admin's tunables: rank XP, Quartermaster, milestones, step goals. */
	values: TunableValues = DEFAULT_TUNABLES
): Promise<WeaponReportNews[]> {
	const reports = db.collection<StoredWeaponReport>(WEAPON_REPORTS);
	const reportKey = `${report.serverId}:${report.reportId}`;
	if (!(await claimOnce(reports, { _id: reportKey, createdAt: now }))) {
		const first = await reports.findOne({ _id: reportKey });
		return Array.isArray(first?.news) ? first.news : [];
	}
	const countsJobs = (report.counters ?? 0) >= WEAPON_JOB_COUNTERS;
	try {
		// A merc listed twice is one merc.
		const mercs = new Map<string, WeaponReportPlayer["weapons"][number][]>();
		for (const player of report.players) {
			mercs.set(player.steamId, [
				...(mercs.get(player.steamId) ?? []),
				...player.weapons,
			]);
		}
		const news: WeaponReportNews[] = [];
		// A merc with nothing new is still told of ranks left over from an
		// earlier answer that was full.
		for (const [steamId, weapons] of mercs) {
			const counts = foldWeaponReport(weapons);
			const strikes = await countMerc(
				db,
				steamId,
				counts,
				now,
				values,
				countsJobs
			);
			if (strikes.length > 0) {
				news.push({ steamId, strikes });
			}
		}
		await reports
			.updateOne({ _id: reportKey }, { $set: { news } })
			.catch(() => undefined);
		return news;
	} catch (error) {
		// Forget the report so the game server's retry is counted. Mercs
		// counted before the failure count again then: a rare double count
		// beats a lost report.
		await reports.deleteOne({ _id: reportKey }).catch(() => undefined);
		throw error;
	}
}

// Reads.

export interface WeaponMasteryEntry extends WeaponMasteryProgress {
	counts: WeaponCounts;
}

/** The signed-in merc's own weapon mastery. */
export interface WeaponMasteryAnswer {
	/** Every rank key held: weapon ranks, Quartermasters, milestones. */
	held: string[];
	titles: string[];
	weapons: Record<string, WeaponMasteryEntry>;
}

/** Any merc's weapon mastery, without the raw counts. */
export interface WeaponMasteryPublicAnswer {
	titles: string[];
	weapons: Record<string, WeaponMasteryProgress>;
}

export function emptyWeaponMastery(): WeaponMasteryAnswer {
	return { held: [], titles: [], weapons: {} };
}

/** A merc's weapon mastery. Titles are the ones a game server announced. */
export async function readWeaponMastery(
	db: Db,
	steamId: string,
	values: TunableValues = DEFAULT_TUNABLES
): Promise<WeaponMasteryAnswer> {
	const doc = await db
		.collection<StoredWeaponMastery>(WEAPON_MASTERY_COLLECTION)
		.findOne({ _id: steamId });
	if (!doc) {
		return emptyWeaponMastery();
	}
	const counts = countsOf(doc);
	const paid = paidOf(doc);
	const snapshot = standingOf(doc, values);
	const weapons: Record<string, WeaponMasteryEntry> = {};
	for (const [id, progress] of Object.entries(snapshot)) {
		weapons[id] = { counts: counts[id] ?? {}, ...progress };
	}
	const held = weaponRanksHeld(snapshot);
	const known = new Set(held);
	for (const key of paid) {
		if (!known.has(key) && weaponStrikeWith(key, values)) {
			known.add(key);
			held.push(key);
		}
	}
	const titles = paid.flatMap((key) => {
		const title = weaponStrikeWith(key, values)?.title;
		return title ? [title] : [];
	});
	return { held, titles, weapons };
}

/** The public view: ranks and Strange names, never the counts. */
export function publicWeaponMastery(
	answer: WeaponMasteryAnswer
): WeaponMasteryPublicAnswer {
	const weapons: Record<string, WeaponMasteryProgress> = {};
	for (const [id, entry] of Object.entries(answer.weapons)) {
		weapons[id] = {
			goal: entry.goal,
			progress: entry.progress,
			rank: entry.rank,
			strange: entry.strange,
			strangeCount: entry.strangeCount,
		};
	}
	return { titles: answer.titles, weapons };
}

/** Index for the report rows, created in the background at start. */
export const ensureWeaponMasteryIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run((db) =>
			db
				.collection(WEAPON_REPORTS)
				.createIndex(
					{ createdAt: 1 },
					{ expireAfterSeconds: REPORT_TTL_SECONDS }
				)
		)
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the weapon report index")
			),
			Effect.orElseSucceed(() => "")
		);
});
