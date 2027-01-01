import {
	buildLevelsAnswer,
	DEFAULT_TUNABLES,
	formatBars,
	isLevelClass,
	type LevelReward,
	type LevelsAnswer,
	levelKeysReached,
	levelReward,
	levelTuningWith,
	type TunableValues,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { REWARD_GRANTS, type StoredRewardGrant } from "./birthday-store";
import { insertOnce, upsertOnce } from "./lib/mongo-once";
import { isRecord, whole } from "./lib/stored-values";
import { withoutRenamed } from "./renamed-servers";
import { readWeaponCounts } from "./weapon-mastery-store";

// Levels: career prestige, season stars, class levels and weapon levels (the
// rules are in `@renown/game-data` levels.ts and levels-answer.ts).
//
// - `renown_levels` holds one document per merc, keyed by Steam ID: what
//   each game server last reported (career XP, class XP and seconds, season
//   XP past level 100 and its season), and `paid`, every milestone key a
//   game server was told to pay. Every server keeps its own count of what a
//   merc earned there, so a merc's figures are the sum of them (#133).
// - Weapon levels come from the weapon mastery counts (weapon-mastery-store).
// - A milestone key is added to `paid` by a write that only goes through
//   while the key is not there, so it is paid once, also when two servers
//   sync at once. The game server announces; the API gives the bars (a
//   reward grant the wallet credits) and the Locker item (a reward grant on
//   its item id) itself.
// - Only a plugin that reports class XP gets milestones, so an older plugin
//   never hears of a reward it cannot announce.

export const LEVELS_COLLECTION = "renown_levels";

/** Most milestones one sync answer hands out. */
export const LEVEL_NEWS_MAX = 8;

/** What one game server last reported for a merc. */
export interface StoredLevelServer {
	at: Date;
	careerXp: number;
	classSeconds: Record<string, number>;
	classXp: Record<string, number>;
	seasonNumber: number;
	seasonOvertimeXp: number;
}

export interface StoredLevels {
	/** The Steam ID. */
	_id: string;
	createdAt: Date;
	paid: string[];
	servers: Record<string, StoredLevelServer>;
	steamId: string;
	updatedAt: Date;
}

/** A sync's level figures, as the route hands them over. */
export interface LevelSyncReport {
	careerXp: number;
	/** Their career XP from every server and the site (progress-reads.ts). */
	totalCareerXp?: number;
	classSeconds: Readonly<Partial<Record<string, number>>>;
	classXp: Readonly<Partial<Record<string, number>>>;
	/** Pay what the levels give, but tell no game server of it yet. */
	hold?: boolean;
	/** The season the sync's season XP counts in. */
	seasonNumber: number;
	seasonOvertimeXp: number;
	/** Season XP past level 100 that only all servers and the site together
	 * have (progress-reads.ts seasonOverXpOf). */
	totalSeasonOverXp?: number;
	serverId: string;
	steamId: string;
}

/** A milestone as the sync answer tells the game server of it. */
export type LevelNews = Pick<
	LevelReward,
	"bars" | "itemName" | "key" | "kind" | "name" | "title"
>;

/** A merc's figures over all their game servers. */
export interface LevelFigures {
	careerXp: number;
	classSeconds: Record<string, number>;
	classXp: Record<string, number>;
	seasonOvertimeXp: number;
}

/** Per-class figures, only the nine classes, only whole numbers above 0. */
function byClass(value: unknown): Record<string, number> {
	const out: Record<string, number> = {};
	if (!isRecord(value)) {
		return out;
	}
	for (const [classId, amount] of Object.entries(value)) {
		const clean = whole(amount);
		if (isLevelClass(classId) && clean > 0) {
			out[classId] = clean;
		}
	}
	return out;
}

function paidOf(doc: unknown): string[] {
	const paid = isRecord(doc) ? doc.paid : undefined;
	return Array.isArray(paid)
		? paid.filter((key): key is string => typeof key === "string")
		: [];
}

/**
 * The merc's figures over all their game servers, added up: class XP and
 * seconds per class, career XP, and the season XP past level 100 in the rows
 * of `seasonNumber` (null: every row counts, for seasons that keep their XP).
 * A renamed server counts once (renamed-servers.ts).
 */
export function levelFiguresOf(
	doc: unknown,
	seasonNumber: number | null
): LevelFigures {
	const figures: LevelFigures = {
		careerXp: 0,
		classSeconds: {},
		classXp: {},
		seasonOvertimeXp: 0,
	};
	const servers = isRecord(doc) ? doc.servers : undefined;
	if (!isRecord(servers)) {
		return figures;
	}
	for (const [, row] of withoutRenamed(Object.entries(servers), ([id]) => id)) {
		if (!isRecord(row)) {
			continue;
		}
		figures.careerXp += whole(row.careerXp);
		for (const [field, sum] of [
			["classXp", figures.classXp],
			["classSeconds", figures.classSeconds],
		] as const) {
			for (const [classId, amount] of Object.entries(byClass(row[field]))) {
				sum[classId] = (sum[classId] ?? 0) + amount;
			}
		}
		if (seasonNumber === null || row.seasonNumber === seasonNumber) {
			figures.seasonOvertimeXp += whole(row.seasonOvertimeXp);
		}
	}
	return figures;
}

/** Keeps what one game server reported for a merc. */
export async function recordLevelSync(
	db: Db,
	report: LevelSyncReport,
	now: Date
): Promise<void> {
	const row: StoredLevelServer = {
		at: now,
		careerXp: whole(report.careerXp),
		classSeconds: byClass(report.classSeconds),
		classXp: byClass(report.classXp),
		seasonNumber: Math.max(0, Math.floor(report.seasonNumber)),
		seasonOvertimeXp: whole(report.seasonOvertimeXp),
	};
	await upsertOnce(() =>
		db.collection<StoredLevels>(LEVELS_COLLECTION).updateOne(
			{ _id: report.steamId },
			{
				$set: { [`servers.${report.serverId}`]: row, updatedAt: now },
				$setOnInsert: { createdAt: now, paid: [], steamId: report.steamId },
			},
			{ upsert: true }
		)
	);
}

/** Gives a reward grant once per id (daily-duty-store grantOnce). */
async function grantOnce(
	db: Db,
	steamId: string,
	id: string,
	grant: Pick<StoredRewardGrant, "bars" | "itemId" | "kind" | "label">,
	now: Date
): Promise<void> {
	await insertOnce(db.collection<StoredRewardGrant>(REWARD_GRANTS), id, {
		at: now,
		bars: grant.bars,
		itemId: grant.itemId,
		kind: grant.kind,
		label: grant.label,
		source: "levels",
		steamId,
	});
}

/** The bars and the Locker item a milestone gives, each once. */
async function payReward(
	db: Db,
	steamId: string,
	reward: LevelReward,
	now: Date
): Promise<void> {
	if (reward.bars > 0) {
		await grantOnce(
			db,
			steamId,
			`${steamId}:levels:${reward.key}`,
			{
				bars: reward.bars,
				itemId: "australium-bars",
				kind: "bars",
				label: formatBars(reward.bars),
			},
			now
		);
	}
	if (reward.itemId && reward.itemKind) {
		await grantOnce(
			db,
			steamId,
			`${steamId}:${reward.itemId}`,
			{
				bars: 0,
				itemId: reward.itemId,
				kind: reward.itemKind,
				label: reward.itemName,
			},
			now
		);
	}
}

/**
 * Keeps a sync's figures and hands out the milestones no game server was
 * told to pay yet: at most `LEVEL_NEWS_MAX`, lower ones first. Stars count
 * in `seasonKey` (0 when seasons keep their XP).
 */
export async function syncLevels(
	db: Db,
	report: LevelSyncReport,
	now: Date,
	/** Admin's tunables: the level numbers and whether seasons reset XP. */
	values: TunableValues = DEFAULT_TUNABLES
): Promise<LevelNews[]> {
	await recordLevelSync(db, report, now);
	const collection = db.collection<StoredLevels>(LEVELS_COLLECTION);
	const [doc, weapons] = await Promise.all([
		collection.findOne({ _id: report.steamId }),
		readWeaponCounts(db, report.steamId),
	]);
	if (!doc) {
		return [];
	}
	const tuning = levelTuningWith(values);
	const resetXp = values.seasons.resetXp;
	const figures = levelFiguresOf(doc, resetXp ? report.seasonNumber : null);
	const paid = new Set(paidOf(doc));
	const keys = levelKeysReached(
		{
			careerXp: Math.max(figures.careerXp, whole(report.totalCareerXp)),
			classXp: figures.classXp,
			seasonKey: resetXp ? report.seasonNumber : 0,
			seasonOvertimeXp:
				figures.seasonOvertimeXp + whole(report.totalSeasonOverXp),
			weaponCounts: weapons.counts,
		},
		tuning
	);
	const news: LevelNews[] = [];
	for (const key of keys) {
		if (news.length >= LEVEL_NEWS_MAX) {
			break;
		}
		if (paid.has(key)) {
			continue;
		}
		const reward = levelReward(key, tuning);
		if (!reward) {
			continue;
		}
		// The grants first: they are keyed, so a sync that loses the claim
		// below writes nothing new, and a failed claim loses no bars.
		await payReward(db, report.steamId, reward, now);
		if (report.hold) {
			continue;
		}
		// Only the write that adds the key hands the milestone out.
		const claimed = await collection.updateOne(
			{ _id: report.steamId, paid: { $ne: key } },
			{ $addToSet: { paid: key } }
		);
		if (claimed.modifiedCount === 1) {
			news.push({
				bars: reward.bars,
				itemName: reward.itemName,
				key: reward.key,
				kind: reward.kind,
				name: reward.name,
				title: reward.title,
			});
		}
	}
	return news;
}

/**
 * A merc's levels answer. `latestCareerXp` is their career XP from every
 * server and the site (progress-reads.ts), so a merc no new plugin reported
 * yet still shows their prestige. `seasonOverXp` is their season XP past level
 * 100 that no server counted as overtime by itself (seasonOverXpOf).
 */
export async function readLevels(
	db: Db,
	steamId: string,
	known: {
		latestCareerXp: number;
		seasonNumber: number;
		seasonOverXp: number;
	},
	values: TunableValues = DEFAULT_TUNABLES
): Promise<LevelsAnswer> {
	const [doc, weapons] = await Promise.all([
		db.collection<StoredLevels>(LEVELS_COLLECTION).findOne({ _id: steamId }),
		readWeaponCounts(db, steamId),
	]);
	const figures = levelFiguresOf(
		doc,
		values.seasons.resetXp ? known.seasonNumber : null
	);
	return buildLevelsAnswer(
		{
			careerXp: Math.max(figures.careerXp, whole(known.latestCareerXp)),
			classSeconds: figures.classSeconds,
			classXp: figures.classXp,
			paid: paidOf(doc),
			seasonNumber: known.seasonNumber,
			seasonOvertimeXp: figures.seasonOvertimeXp + whole(known.seasonOverXp),
			steamId,
			weaponCarried: weapons.carried,
			weaponCounts: weapons.counts,
		},
		levelTuningWith(values)
	);
}

/** The answer of a merc with no linked Steam ID. */
export function emptyLevels(
	values: TunableValues = DEFAULT_TUNABLES
): LevelsAnswer {
	return buildLevelsAnswer(
		{
			careerXp: 0,
			classSeconds: {},
			classXp: {},
			paid: [],
			seasonNumber: null,
			seasonOvertimeXp: 0,
			steamId: null,
			weaponCounts: {},
		},
		levelTuningWith(values)
	);
}
