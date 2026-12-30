import {
	ACHIEVEMENT_TIERS,
	cleanShowcase,
	collectorOwned,
	DEFAULT_PROFILE,
	effectiveTunables,
	isChargeMasteryId,
	parseShowcaseKey,
	type RenownAdminConfig,
	SERVICE_BADGE_MAX_YEARS,
	showcaseKey,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import {
	type AchievementContractRules,
	readAchievementProgress,
} from "./achievement-store";
import { readCollectorInputs, readCollectorStanding } from "./collector-store";
import { inventoryFromProgress, type StoredServerProgress } from "./domain";
import { isRecord } from "./lib/stored-values";
import { readClassMastery } from "./mastery-store";
import { readEarlyRewardsOf } from "./recruit-drive";
import { readServiceStanding } from "./service-store";
import { Database } from "./services/database";
import type { StoredProfile } from "./store";

// The profile showcase: up to six things a merc features on their profile,
// from everything they have earned. Each slot is a key that describes its
// item on its own (see `@renown/game-data` showcase.ts):
//
//   coin:<achievementId>:<tier>   an achievement coin that was struck
//   medal:<badge name>            a season medal, a profile badge, or a
//                                 recruitment drive badge or medal
//   grade:<first level>           a season grade (1, 26, 51, 76) reached
//   robot:<robotId>               a robot collected in the Collector's Book
//   stamp:<mapId>                 a map with a mission cleared
//   mastery:<classId>:<rank>      a class mastery rank reached
//   collector:<level>             a Collector level reached
//   spell:<spellId>               a spell token held
//   boss:<bossId>                 a Halloween boss defeated
//   service:<years>               a Years of Service club badge earned
//
// Saving keeps only keys the merc owns. Reading checks again, so an item the
// merc no longer has (a spent spell token) drops off the shelf, and a coin, a
// shield, the Collector level or a service badge shows at the tier the merc
// has now. The picker offers only that tier (`showcaseChoices`).

export const SHOWCASES = "renown_showcases";

const GRADE_LEVELS = new Set([1, 26, 51, 76]);
// Every merc starts at season level 1, with the first grade's badge, before
// a game server reports any XP (the site shows them at level 1 too).
const FIRST_SEASON_LEVEL = 1;
const PROGRESS_LIMIT = 64;

export interface StoredShowcase {
	/** The account ID. */
	_id: string;
	slots: string[];
	steamId: string | null;
	updatedAt: Date;
}

/** What a merc owns, for checking showcase keys. */
export interface ShowcaseOwnership {
	badges: ReadonlySet<string>;
	bosses: ReadonlySet<string>;
	coins: ReadonlyMap<string, number>;
	collectorLevel: number;
	gradeLevel: number;
	mastery: ReadonlyMap<string, number>;
	robots: ReadonlySet<string>;
	/** Years of service: every club badge up to this year is owned. */
	serviceYears: number;
	spells: ReadonlySet<string>;
	stamps: ReadonlySet<string>;
}

/** Whether a merc owns the item a showcase key names. */
export function ownsShowcaseKey(
	owned: ShowcaseOwnership,
	key: string
): boolean {
	const item = parseShowcaseKey(key);
	if (!item) {
		return false;
	}
	switch (item.kind) {
		case "boss":
			return owned.bosses.has(item.bossId);
		case "coin":
			return (owned.coins.get(item.achievementId) ?? -1) >= item.tier;
		case "collector":
			return item.level <= owned.collectorLevel;
		case "grade":
			return GRADE_LEVELS.has(item.level) && item.level <= owned.gradeLevel;
		case "mastery":
			return (owned.mastery.get(item.classId) ?? 0) >= item.rank;
		case "medal":
			return owned.badges.has(item.badge);
		case "robot":
			return owned.robots.has(item.robotId);
		case "service":
			return item.years <= owned.serviceYears;
		case "spell":
			return owned.spells.has(item.spellId);
		case "stamp":
			return owned.stamps.has(item.mapId);
		default:
			return false;
	}
}

/**
 * Every key the merc can feature: the top tier of each coin and rank of each
 * mastery, every medal, grade, robot, stamp, spell and boss, and the
 * Collector level and Years of Service reached. The site's picker offers
 * these, so it never offers what a save would refuse.
 */
export function showcaseChoices(owned: ShowcaseOwnership): string[] {
	const keys: string[] = [];
	for (const [achievementId, tier] of owned.coins) {
		keys.push(`coin:${achievementId}:${tier}`);
	}
	for (const badge of owned.badges) {
		keys.push(`medal:${badge}`);
	}
	for (const level of GRADE_LEVELS) {
		if (level <= owned.gradeLevel) {
			keys.push(`grade:${level}`);
		}
	}
	for (const [classId, rank] of owned.mastery) {
		keys.push(`mastery:${classId}:${Math.min(rank, 5)}`);
	}
	for (const robotId of owned.robots) {
		keys.push(`robot:${robotId}`);
	}
	for (const mapId of owned.stamps) {
		keys.push(`stamp:${mapId}`);
	}
	for (const spellId of owned.spells) {
		keys.push(`spell:${spellId}`);
	}
	for (const bossId of owned.bosses) {
		keys.push(`boss:${bossId}`);
	}
	if (owned.collectorLevel > 0) {
		keys.push(`collector:${Math.min(owned.collectorLevel, 50)}`);
	}
	if (owned.serviceYears > 0) {
		keys.push(`service:${owned.serviceYears}`);
	}
	return keys.filter((key) => ownsShowcaseKey(owned, key));
}

/** The key of an owned item at the tier the merc has reached. */
function atReachedTier(owned: ShowcaseOwnership, key: string): string {
	const item = parseShowcaseKey(key);
	switch (item?.kind) {
		case "coin":
			return showcaseKey({
				...item,
				tier: owned.coins.get(item.achievementId) ?? item.tier,
			});
		case "collector":
			return showcaseKey({
				...item,
				level: Math.min(owned.collectorLevel, 50),
			});
		case "mastery":
			return showcaseKey({
				...item,
				rank: Math.min(owned.mastery.get(item.classId) ?? item.rank, 5),
			});
		case "service":
			return showcaseKey({
				...item,
				years: Math.min(owned.serviceYears, SERVICE_BADGE_MAX_YEARS),
			});
		default:
			return key;
	}
}

/**
 * The saved keys the merc still owns, in order, each at the tier reached
 * since. Two slots that end on the same item become one.
 */
export function ownedShowcase(
	owned: ShowcaseOwnership,
	keys: readonly unknown[]
): string[] {
	return [
		...new Set(
			cleanShowcase(keys)
				.filter((key) => ownsShowcaseKey(owned, key))
				.map((key) => atReachedTier(owned, key))
		),
	];
}

/** Everything a merc owns that a showcase can feature. */
export async function readShowcaseOwnership(
	db: Db,
	merc: { steamId: string | null; userId: string | null },
	rules: AchievementContractRules,
	config: RenownAdminConfig,
	now: number
): Promise<ShowcaseOwnership> {
	const profile = merc.userId
		? await db
				.collection<StoredProfile>("renown_profiles")
				.findOne({ _id: merc.userId })
		: null;
	const badges = new Set<string>(profile?.badges ?? DEFAULT_PROFILE.badges);
	const steamId = merc.steamId;
	const service = await readServiceStanding(
		db,
		{ accountId: merc.userId, steamId },
		new Date(now)
	);
	if (!steamId) {
		return {
			badges,
			bosses: new Set(),
			coins: new Map(),
			collectorLevel: 0,
			gradeLevel: FIRST_SEASON_LEVEL,
			mastery: new Map(),
			robots: new Set(),
			serviceYears: service.years,
			spells: new Set(),
			stamps: new Set(),
		};
	}
	const [achievements, inputs, collector, mastery, early, rows] =
		await Promise.all([
			readAchievementProgress(db, steamId, rules),
			readCollectorInputs(db, steamId, rules),
			readCollectorStanding(db, steamId, rules, effectiveTunables(config)),
			readClassMastery(db, steamId),
			readEarlyRewardsOf(db, steamId, now),
			db
				.collection<StoredServerProgress>("renown_server_progress")
				.find({ steamId })
				.limit(PROGRESS_LIMIT)
				.toArray(),
		]);

	const coins = new Map<string, number>();
	for (const entry of achievements.achievements) {
		if (entry.tier >= 0 && entry.tier < ACHIEVEMENT_TIERS.length) {
			coins.set(entry.id, entry.tier);
		}
	}

	// Season medals: the badge of every season contract completed.
	const completed = new Set<string>();
	const spells = new Set<string>();
	for (const row of rows) {
		for (const spell of inventoryFromProgress(row).spellTokens) {
			spells.add(spell);
		}
		const contracts = (row as unknown as Record<string, unknown>).contracts;
		if (Array.isArray(contracts)) {
			for (const contract of contracts) {
				if (
					isRecord(contract) &&
					contract.completed === true &&
					typeof contract.id === "string"
				) {
					completed.add(contract.id);
				}
			}
		}
	}
	for (const entry of config.seasonContracts) {
		const badge = entry.badge ?? entry.reward?.badge ?? "";
		if (entry.id && badge && completed.has(entry.id)) {
			badges.add(badge);
		}
	}
	// Recruitment drive badges and medals.
	for (const reward of early) {
		if (reward.kind === "badge" || reward.kind === "medal") {
			badges.add(reward.label);
		}
	}

	const ranks = new Map<string, number>();
	for (const [classId, progress] of Object.entries(mastery.classMastery)) {
		// The showcase draws class badges; a charged robot tier has none.
		if (progress && progress.rank > 0 && !isChargeMasteryId(classId)) {
			ranks.set(classId, progress.rank);
		}
	}
	const book = collectorOwned(inputs);
	return {
		badges,
		bosses: book.bosses,
		coins,
		collectorLevel: collector.level,
		gradeLevel: Math.max(FIRST_SEASON_LEVEL, inputs.seasonLevel),
		mastery: ranks,
		robots: book.robots,
		serviceYears: service.years,
		spells,
		stamps: book.stamps,
	};
}

/** The account behind a Steam ID, or null. */
export async function findUserOfSteamId(
	db: Db,
	steamId: string
): Promise<string | null> {
	const account = await db
		.collection<{ accountId?: string; providerId?: string; userId?: string }>(
			"account"
		)
		.findOne({ accountId: steamId, providerId: "steam" });
	return account?.userId ?? null;
}

/** A merc's saved showcase, with only what they still own. */
export async function readShowcase(
	db: Db,
	merc: { steamId: string | null; userId: string },
	rules: AchievementContractRules,
	config: RenownAdminConfig,
	now: number
): Promise<string[]> {
	const stored = await db
		.collection<StoredShowcase>(SHOWCASES)
		.findOne({ _id: merc.userId });
	if (!stored || stored.slots.length === 0) {
		return [];
	}
	const owned = await readShowcaseOwnership(db, merc, rules, config, now);
	return ownedShowcase(owned, stored.slots);
}

/** Your own showcase, and every key you can put on it. */
export async function readOwnShowcase(
	db: Db,
	merc: { steamId: string | null; userId: string },
	rules: AchievementContractRules,
	config: RenownAdminConfig,
	now: number
): Promise<{ choices: string[]; slots: string[] }> {
	const [stored, owned] = await Promise.all([
		db.collection<StoredShowcase>(SHOWCASES).findOne({ _id: merc.userId }),
		readShowcaseOwnership(db, merc, rules, config, now),
	]);
	return {
		choices: showcaseChoices(owned),
		slots: stored ? ownedShowcase(owned, stored.slots) : [],
	};
}

/**
 * Saves a merc's showcase. Keys they do not own are left out and listed as
 * refused, so the site can say why.
 */
export async function saveShowcase(
	db: Db,
	merc: { steamId: string | null; userId: string },
	slots: readonly string[],
	rules: AchievementContractRules,
	config: RenownAdminConfig,
	now: number
): Promise<{ choices: string[]; refused: string[]; slots: string[] }> {
	const owned = await readShowcaseOwnership(db, merc, rules, config, now);
	const clean = cleanShowcase(slots);
	const kept = clean.filter((key) => ownsShowcaseKey(owned, key));
	const refused = clean.filter((key) => !kept.includes(key));
	await db.collection<StoredShowcase>(SHOWCASES).updateOne(
		{ _id: merc.userId },
		{
			$set: {
				slots: kept,
				steamId: merc.steamId,
				updatedAt: new Date(now),
			},
		},
		{ upsert: true }
	);
	return { choices: showcaseChoices(owned), refused, slots: kept };
}

/** Index for public reads by Steam ID, created in the background at start. */
export const ensureShowcaseIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run((db) => db.collection(SHOWCASES).createIndex({ steamId: 1 }))
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the showcase index")
			),
			Effect.orElseSucceed(() => "")
		);
});
