import {
	type CatalogStatKey,
	type ClassStatTotals,
	COMMUNITY_STAT_KEYS,
	type CommunityStatsAnswer,
	formerServerIds,
	isCatalogStatKey,
	type PlayerStatSheet,
	RANKED_CLASS_STATS,
	rankStatBoard,
	safeCount,
	STAT_CATALOG,
	type StatBoardCandidate,
	type StatScope,
	statDeltas,
} from "@renown/game-data";
import type { Db } from "mongodb";

import type { StoredServerProgress } from "./domain";
import { isDuplicateKey } from "./lib/mongo-once";
import { isRecord } from "./lib/stored-values";

// MvM stat totals (game-data mvm-stats.ts): one career and one season total
// per merc, and one community total of every merc, for the Stats screen, the
// stat boards and the "All mercs" page.
//
// A game server reports each merc's totals on that server, every sync. The
// growth since the last report it counted is added here, so a report that
// arrives twice (a lost answer, a retry) adds nothing the second time:
//   - renown_stat_marks: per server and merc, the last report counted;
//   - renown_stat_totals: per merc, `career` and `seasons.<number>`;
//   - renown_stat_community: `_id: "all"`, the same sums over every merc.
// A renamed server (#222) goes on from the mark of its old id.
// The first report from a server adds that server's whole total to the
// career (it was earned before this store existed) but only its growth since
// the server's previous report to the season.
//
// Totals are plain numbers added with $inc. MongoDB turns an int that would
// pass 2^31 into a 64-bit long, never a negative number, and safeCount reads
// longs and doubles back as exact numbers up to 2^53 - 1.

export const STAT_TOTALS = "renown_stat_totals";
export const STAT_MARKS = "renown_stat_marks";
export const STAT_COMMUNITY = "renown_stat_community";
const COMMUNITY_ID = "all";
/** renown_stat_marks: the last report counted, per server and merc. */
export interface StoredStatMark {
	/** serverId:steamId */
	_id: string;
	/** The mark under the server's old id this one goes on from (#222). */
	carriedFrom?: string;
	sequence: number;
	stats: Record<string, unknown>;
	updatedAt: Date;
}

/** The sums kept per merc and for the community, by stat id. */
export interface StoredStatSums {
	_id: string;
	career?: Record<string, number>;
	/** By season number. */
	seasons?: Record<string, Record<string, number>>;
	updatedAt: Date;
}

/** renown_stat_totals: one merc's sums, by Steam ID. */
interface StoredStatTotals extends StoredStatSums {
	steamId: string;
}

/** renown_stat_community: the sums of every merc, `_id: "all"`. */
interface StoredStatCommunity extends StoredStatSums {
	mercs: number;
}
const STEAM_ID = /^[0-9]{17}$/;
/** Most merc documents one board reads before ranking. */
export const STAT_BOARD_READ_LIMIT = 20_000;

const BEST_KEYS = STAT_CATALOG.filter((entry) => entry.kind === "best").map(
	(entry) => entry.id
);

export interface StatReport {
	serverId: string;
	steamId: string;
	sequence: number;
	/** The season this sync counts in. */
	seasonNumber: number;
	/** This server's report before this sync (renown_server_progress). */
	previousStats: Record<string, unknown> | null;
	stats: Record<string, unknown>;
	now: Date;
}

function prefixed(prefix: string, values: Record<string, number>) {
	return Object.fromEntries(
		Object.entries(values).map(([key, value]) => [`${prefix}.${key}`, value])
	);
}

/** The mark this server left under an id it had before (#222). */
async function formerMark(
	db: Db,
	{ serverId, steamId }: StatReport
): Promise<StoredStatMark | null> {
	const former = formerServerIds(serverId).map((id) => `${id}:${steamId}`);
	return former.length > 0
		? await db
				.collection<StoredStatMark>(STAT_MARKS)
				.findOne({ _id: { $in: former } })
		: null;
}

/** Reads of the mark before a report that keeps losing races gives up. */
const CLAIM_TRIES = 5;

/**
 * Claims this report for counting, with the stats of the report counted
 * before it as the base its growth is measured from. False when it (or a
 * later one) was counted already, so nothing is added twice.
 *
 * The mark only moves from the exact mark that was read: a report that loses
 * a race with another one of the same server and merc reads the new mark and
 * tries again, so its growth is measured from the report counted just before
 * it, never from an older one (which would count the same growth twice).
 *
 * A stat the report does not name keeps its place in the mark: a game server
 * leaves the class stats out until this API says it takes them, and the
 * report that names them again must only add what they grew by.
 */
async function claimReport(
	db: Db,
	report: StatReport
): Promise<{ counted: boolean; base: Record<string, unknown> | null }> {
	const marks = db.collection<StoredStatMark>(STAT_MARKS);
	const _id = `${report.serverId}:${report.steamId}`;
	const stats = { ...report.stats };
	for (let attempt = 0; attempt < CLAIM_TRIES; attempt += 1) {
		const mark = await marks.findOne({ _id });
		if (!mark) {
			const former = await formerMark(db, report);
			try {
				await marks.insertOne({
					_id,
					...(former ? { carriedFrom: former._id } : {}),
					sequence: report.sequence,
					stats: { ...former?.stats, ...stats },
					updatedAt: report.now,
				});
				return { base: former?.stats ?? null, counted: false };
			} catch (error) {
				if (!isDuplicateKey(error)) {
					throw error;
				}
				// Another report of the same server and merc made the mark
				// first: measure from it.
				continue;
			}
		}
		const known = typeof mark.sequence === "number" ? mark.sequence : null;
		if (known !== null && known >= report.sequence) {
			return { base: null, counted: true };
		}
		const base = isRecord(mark.stats) ? mark.stats : {};
		const result = await marks.updateOne(
			{ _id, sequence: known ?? { $exists: false } },
			{
				$set: {
					sequence: report.sequence,
					stats: { ...base, ...stats },
					updatedAt: report.now,
				},
			}
		);
		if (result.matchedCount === 1) {
			return { base, counted: false };
		}
	}
	// Still losing: the next report of this server and merc counts the
	// growth from the mark it finds.
	return { base: null, counted: true };
}

/** Adds one sync's growth to the merc's and the community's totals. */
export async function recordStatTotals(
	db: Db,
	report: StatReport
): Promise<void> {
	if (!STEAM_ID.test(report.steamId)) {
		return;
	}
	const claim = await claimReport(db, report);
	if (claim.counted) {
		return;
	}
	const seasonBase = claim.base ?? report.previousStats;
	const career = statDeltas(claim.base, report.stats, COMMUNITY_STAT_KEYS);
	const season = statDeltas(seasonBase, report.stats, COMMUNITY_STAT_KEYS);
	const seasonPath = `seasons.${report.seasonNumber}`;
	const totals = db.collection<StoredStatTotals>(STAT_TOTALS);
	const existing = await totals.findOne({ _id: report.steamId });
	// A best only rises: the career keeps the highest, the season the
	// highest reached while it ran. $max below keeps a higher one that another
	// server's report wrote since this read.
	const bests: Record<string, number> = {};
	for (const key of BEST_KEYS) {
		const value = safeCount(report.stats[key]);
		const careerBest = safeCount(readPath(existing, `career.${key}`));
		if (value > careerBest) {
			bests[`career.${key}`] = value;
		}
		const grown = value > safeCount(seasonBase?.[key]);
		if (
			grown &&
			value > safeCount(readPath(existing, `${seasonPath}.${key}`))
		) {
			bests[`${seasonPath}.${key}`] = value;
		}
	}
	const increments = {
		...prefixed("career", career),
		...prefixed(seasonPath, season),
	};
	if (Object.keys(increments).length === 0 && Object.keys(bests).length === 0) {
		return;
	}
	const result = await totals.updateOne(
		{ _id: report.steamId },
		{
			$inc: increments,
			$max: bests,
			$set: { steamId: report.steamId, updatedAt: report.now },
		},
		{ upsert: true }
	);
	const newMerc = result.upsertedCount === 1 ? 1 : 0;
	if (Object.keys(increments).length === 0 && newMerc === 0) {
		return;
	}
	await db.collection<StoredStatCommunity>(STAT_COMMUNITY).updateOne(
		{ _id: COMMUNITY_ID },
		{
			$inc: { ...increments, mercs: newMerc },
			$set: { updatedAt: report.now },
		},
		{ upsert: true }
	);
}

function readPath(document: unknown, path: string): unknown {
	let value: unknown = document;
	for (const part of path.split(".")) {
		if (!isRecord(value)) {
			return undefined;
		}
		value = value[part];
	}
	return value;
}

/** Known stats only, each a safe count. */
function countsOf(value: unknown): Record<string, number> {
	if (!isRecord(value)) {
		return {};
	}
	return Object.fromEntries(
		Object.entries(value).flatMap(([key, raw]) =>
			isCatalogStatKey(key) && safeCount(raw) > 0 ? [[key, safeCount(raw)]] : []
		)
	);
}

/** One merc's career and season totals. */
export async function readStatSheet(
	db: Db,
	steamId: string,
	seasonNumber: number,
	displayName: string
): Promise<PlayerStatSheet> {
	const doc = await db
		.collection<StoredStatTotals>(STAT_TOTALS)
		.findOne({ _id: steamId });
	const updatedAt =
		doc?.updatedAt instanceof Date ? doc.updatedAt.toISOString() : null;
	return {
		career: countsOf(doc?.career),
		displayName,
		season: countsOf(readPath(doc, `seasons.${seasonNumber}`)),
		seasonNumber,
		steamId,
		updatedAt,
	};
}

/**
 * A merc's career stats, for what a stat earns: coins (achievement-store.ts)
 * and items (cosmetics-earned.ts). The totals kept here, or what `progress`
 * adds up to over their game servers (progress-reads.ts) where that is more:
 * a server from before the totals has not reported to them.
 */
export async function readCareerStats(
	db: Db,
	steamId: string,
	progress: StoredServerProgress | undefined
): Promise<Partial<Record<CatalogStatKey, number>>> {
	const doc = await db
		.collection<StoredStatTotals>(STAT_TOTALS)
		.findOne({ _id: steamId });
	const career = countsOf(doc?.career);
	const added = countsOf(progress?.stats);
	return Object.fromEntries(
		STAT_CATALOG.flatMap(({ id }) => {
			const value = Math.max(career[id] ?? 0, added[id] ?? 0);
			return value > 0 ? [[id, value]] : [];
		})
	);
}

/** Every merc's value of one stat, best first, before names. */
export async function readStatCandidates(
	db: Db,
	stat: string,
	scope: StatScope,
	seasonNumber: number,
	only?: readonly string[]
): Promise<StatBoardCandidate[]> {
	const path =
		scope === "season" ? `seasons.${seasonNumber}.${stat}` : `career.${stat}`;
	const filter: Record<string, unknown> = { [path]: { $gt: 0 } };
	if (only) {
		filter.steamId = { $in: [...only] };
	}
	const docs = await db
		.collection(STAT_TOTALS)
		.find(filter, { projection: { [path]: 1, steamId: 1 } })
		.sort({ [path]: -1 })
		.limit(STAT_BOARD_READ_LIMIT)
		.toArray();
	return docs.flatMap((doc) => {
		const steamId = typeof doc.steamId === "string" ? doc.steamId : "";
		if (!STEAM_ID.test(steamId)) {
			return [];
		}
		return [
			{
				displayName: `Steam ${steamId.slice(-6)}`,
				steamId,
				value: safeCount(readPath(doc, path)),
			},
		];
	});
}

/** Every merc's class stats (game-data class-stats.ts) in both scopes, in one
 *  read, for where one merc stands among them. */
export async function readClassStatTotals(
	db: Db,
	seasonNumber: number
): Promise<Record<StatScope, ClassStatTotals[]>> {
	const paths = { career: "career", season: `seasons.${seasonNumber}` };
	const fields = RANKED_CLASS_STATS.flatMap((stat) => [
		`${paths.career}.${stat}`,
		`${paths.season}.${stat}`,
	]);
	const docs = await db
		.collection(STAT_TOTALS)
		.find(
			{},
			{
				projection: {
					steamId: 1,
					...Object.fromEntries(fields.map((field) => [field, 1])),
				},
			}
		)
		.limit(STAT_BOARD_READ_LIMIT)
		.toArray();
	const totals = (path: string): ClassStatTotals[] =>
		docs.flatMap((doc) => {
			const steamId = typeof doc.steamId === "string" ? doc.steamId : "";
			const counts = countsOf(readPath(doc, path));
			return STEAM_ID.test(steamId) && Object.keys(counts).length > 0
				? [{ counts, steamId }]
				: [];
		});
	return { career: totals(paths.career), season: totals(paths.season) };
}

/** One stat board: the top mercs, without countries or Steam names yet. */
export async function readStatBoardRows(
	db: Db,
	stat: string,
	scope: StatScope,
	seasonNumber: number,
	only?: readonly string[]
) {
	return rankStatBoard(
		await readStatCandidates(db, stat, scope, seasonNumber, only)
	).map(({ country: _country, ...row }) => row);
}

/** Every merc's totals added up. */
export async function readCommunityStats(
	db: Db,
	seasonNumber: number,
	now: Date
): Promise<CommunityStatsAnswer> {
	const doc = await db
		.collection<StoredStatCommunity>(STAT_COMMUNITY)
		.findOne({ _id: COMMUNITY_ID });
	return {
		career: countsOf(doc?.career),
		generatedAt: now.toISOString(),
		mercs: safeCount(doc?.mercs),
		season: countsOf(readPath(doc, `seasons.${seasonNumber}`)),
		seasonNumber,
	};
}
