import {
	bestCasualLevel,
	COSMETIC_CATALOG,
	type CosmeticEarnRule,
	type CosmeticItem,
	cosmeticEarnRule,
	isCatalogStatKey,
	weaponRankKey,
} from "@renown/game-data";
import type { Db } from "mongodb";
import {
	type EarnedItem,
	recordEarnedItems,
} from "./account-history/earned-items";
import { ACHIEVEMENT_COINS } from "./achievement-store";
import {
	COSMETIC_WALLETS,
	ensureWallet,
	readWallet,
	type StoredWallet,
} from "./bar-store";
import { REWARD_GRANTS } from "./birthday-store";
import { COLLECTOR_MILESTONES_COLLECTION } from "./collector-store";
import type { StoredServerProgress } from "./domain";
import { isBooster, isContributor } from "./github/account-links-store";
import { isRecord, whole } from "./lib/stored-values";
import { latestServerProgress } from "./progress-reads";
import { CLASS_MASTERY_RANKS } from "./mastery-store";
import { readEarlyRewardsOf } from "./recruit-drive";
import { readCareerStats } from "./stat-totals-store";
import { WEAPON_MASTERY_COLLECTION } from "./weapon-mastery-store";

export const RUN_SESSIONS = "renown_run_sessions";
const SERVER_PROGRESS = "renown_server_progress";

/** Most rows read for one merc from each source. */
const ROW_LIMIT = 200;

/**
 * What a refused buy or equip answers, as the site's mock does; 503 while
 * the bar wallets are held for the bars migration (bars-ready.ts).
 */
export type CosmeticRefusal = {
	error: string;
	status: 400 | 403 | 404 | 409 | 503;
};

/** The ids of every item the API ever granted a merc, each once. */
export async function grantedItemIds(
	db: Db,
	steamId: string
): Promise<string[]> {
	const ids: unknown[] = await db
		.collection(REWARD_GRANTS)
		.distinct("itemId", { steamId });
	return ids.filter((id): id is string => typeof id === "string");
}

// Earned items ---------------------------------------------------------------

/** What of a progress row the earn rules read; the stats come from `total`. */
const EARN_FIELDS = { contracts: 1, seasonNumber: 1, xp: 1 };

/** The facts the earn rules read, each loaded once and only when needed. */
class EarnFacts {
	private readonly cache = new Map<string, Promise<unknown>>();

	constructor(
		private readonly db: Db,
		private readonly steamId: string,
		private readonly now: Date
	) {}

	private once<T>(name: string, load: () => Promise<T>): Promise<T> {
		let found = this.cache.get(name) as Promise<T> | undefined;
		if (!found) {
			found = load();
			this.cache.set(name, found);
		}
		return found;
	}

	private rows(collection: string, filter: Record<string, unknown> = {}) {
		return this.db
			.collection(collection)
			.find({ steamId: this.steamId, ...filter })
			.limit(ROW_LIMIT)
			.toArray() as Promise<Record<string, unknown>[]>;
	}

	progress(): Promise<StoredServerProgress[]> {
		return this.once("progress", () =>
			this.db
				.collection<StoredServerProgress>(SERVER_PROGRESS)
				.find({ steamId: this.steamId }, { projection: EARN_FIELDS })
				.limit(ROW_LIMIT)
				.toArray()
		);
	}

	masteryRanks(): Promise<Record<string, unknown>[]> {
		return this.once("mastery", () => this.rows(CLASS_MASTERY_RANKS));
	}

	/** The weapon mastery rank keys held ("weapon:scattergun:5"). */
	weaponRanks(): Promise<Set<string>> {
		return this.once("weapons", async () => {
			const doc = await this.db
				.collection<{ _id: string; paid?: unknown }>(WEAPON_MASTERY_COLLECTION)
				.findOne({ _id: this.steamId });
			return new Set(
				Array.isArray(doc?.paid)
					? doc.paid.filter((key): key is string => typeof key === "string")
					: []
			);
		});
	}

	collectorLevel(): Promise<number> {
		return this.once("collector", async () =>
			Math.max(
				0,
				...(await this.rows(COLLECTOR_MILESTONES_COLLECTION)).map((row) =>
					whole(row.level)
				)
			)
		);
	}

	coins(): Promise<Record<string, unknown>[]> {
		return this.once("coins", () => this.rows(ACHIEVEMENT_COINS));
	}

	/** Every item ever granted, with no row limit: a merc with many bar and
	 * season pass grants must not lose the older items. */
	grantedItems(): Promise<Set<string>> {
		return this.once(
			"grants",
			async () => new Set(await grantedItemIds(this.db, this.steamId))
		);
	}

	driveRewards(): Promise<Set<string>> {
		return this.once(
			"drive",
			async () =>
				new Set(
					(
						await readEarlyRewardsOf(this.db, this.steamId, this.now.getTime())
					).map((reward) => reward.id)
				)
		);
	}

	completedContracts(): Promise<Set<string>> {
		return this.once("contracts", async () => {
			const done = new Set<string>();
			for (const row of await this.progress()) {
				for (const contract of Array.isArray(row.contracts)
					? row.contracts
					: []) {
					if (
						isRecord(contract) &&
						contract.completed === true &&
						typeof contract.id === "string"
					) {
						done.add(contract.id);
					}
				}
			}
			return done;
		});
	}

	/** A career stat, every game server added up (stat-totals-store.ts). */
	async stat(key: string): Promise<number> {
		const stats = await this.once("stats", async () =>
			readCareerStats(this.db, this.steamId, await this.total())
		);
		return isCatalogStatKey(key) ? (stats[key] ?? 0) : 0;
	}

	/** Progress with every server's XP and stats added up (progress-reads.ts). */
	private total(): Promise<StoredServerProgress | undefined> {
		return this.once("total", () =>
			latestServerProgress(this.db, this.steamId)
		);
	}

	/** The best career level reached: it starts at 1 again in every tier. */
	async careerLevel(): Promise<number> {
		const progress = await this.total();
		return progress ? bestCasualLevel(whole(progress.xp?.career)) : 0;
	}

	/** The level of one season, or the best of any. */
	async seasonLevel(seasonNumber?: number): Promise<number> {
		const total = await this.total();
		return Math.max(
			0,
			...[...(total ? [total] : []), ...(await this.progress())]
				.filter(
					(row) =>
						seasonNumber === undefined ||
						(row.seasonNumber ?? 0) === seasonNumber
				)
				.map((row) => whole(row.xp?.seasonPassLevel))
		);
	}

	contributor(): Promise<boolean> {
		return this.once("contributor", () => isContributor(this.db, this.steamId));
	}

	discordBooster(): Promise<boolean> {
		return this.once("discordBooster", () => isBooster(this.db, this.steamId));
	}

	async playedSeason(seasonNumber: number): Promise<boolean> {
		return (await this.progress()).some(
			(row) => (row.seasonNumber ?? 0) === seasonNumber
		);
	}

	async missionClear(stars: number, playlist?: string): Promise<boolean> {
		const count = await this.db.collection(RUN_SESSIONS).countDocuments({
			completed: true,
			stars: { $gte: stars },
			steamId: this.steamId,
			...(playlist ? { playlistId: playlist } : {}),
		});
		return count > 0;
	}
}

/** True when the merc's facts meet an earn rule. Unread rules are false. */
async function ruleMet(
	rule: CosmeticEarnRule,
	facts: EarnFacts
): Promise<boolean> {
	switch (rule.type) {
		case "classMastery":
			return (await facts.masteryRanks()).some(
				(row) => row.classId === rule.class && whole(row.rank) >= rule.rank
			);
		case "weaponMastery":
			return (await facts.weaponRanks()).has(
				weaponRankKey(rule.weapon, rule.rank)
			);
		case "collectorLevel":
			return (await facts.collectorLevel()) >= rule.level;
		case "achievement":
			return (await facts.coins()).some(
				(row) =>
					row.achievementId === rule.achievementId &&
					typeof row.tier === "number" &&
					row.tier >= rule.tier
			);
		case "contract":
			return (await facts.completedContracts()).has(rule.contractId);
		case "rewardGrant":
			return (await facts.grantedItems()).has(rule.itemId);
		case "recruitDrive":
			return (await facts.driveRewards()).has(rule.reward);
		case "stat":
			return (await facts.stat(rule.stat)) >= rule.count;
		case "careerLevel":
			return (await facts.careerLevel()) >= rule.level;
		case "seasonLevel":
			return (await facts.seasonLevel(rule.seasonNumber)) >= rule.level;
		case "missionClear":
			return facts.missionClear(rule.stars, rule.playlist);
		case "playedSeason":
			return facts.playedSeason(rule.seasonNumber);
		case "contributor":
			return facts.contributor();
		case "discordBooster":
			return facts.discordBooster();
		case "anyOf":
			for (const inner of rule.rules) {
				if (await ruleMet(inner, facts)) {
					return true;
				}
			}
			return false;
		default:
			return false;
	}
}

/**
 * The items whose rule the merc's facts meet, in the order given. The rules
 * are looked at side by side; each fact is still read once (EarnFacts).
 */
async function whatIsMet(
	items: typeof EARNED_ITEMS,
	facts: EarnFacts
): Promise<typeof EARNED_ITEMS> {
	const met = await Promise.all(items.map(({ rule }) => ruleMet(rule, facts)));
	return items.filter((_, index) => met[index]);
}

/**
 * Every item play pays, with its rule: the earned items, and the items on
 * the shelf that play pays too (killstreak sheens, Australium weapons).
 */
const EARNED_ITEMS: readonly { item: CosmeticItem; rule: CosmeticEarnRule }[] =
	COSMETIC_CATALOG.flatMap((item) => {
		const rule = cosmeticEarnRule(item);
		return rule ? [{ item, rule }] : [];
	});

/**
 * Which of these items the merc has earned in play by now. The next read
 * would grant them again, so they are never traded (trading/holdings.ts).
 */
export async function earnedAmong(
	db: Db,
	steamId: string,
	itemIds: ReadonlySet<string>,
	now: Date
): Promise<Set<string>> {
	const facts = new EarnFacts(db, steamId, now);
	const asked = EARNED_ITEMS.filter(({ item }) => itemIds.has(item.id));
	return new Set((await whatIsMet(asked, facts)).map(({ item }) => item.id));
}

/**
 * Grants every earned item the merc now meets the rule of and does not own
 * yet. Returns the ids granted by this call. Items are only added, never
 * taken away.
 */
export async function grantEarnedCosmetics(
	db: Db,
	steamId: string,
	now: Date
): Promise<string[]> {
	const wallet = await readWallet(db, steamId);
	const owned = new Set(wallet?.owned ?? []);
	const facts = new EarnFacts(db, steamId, now);
	const missing = EARNED_ITEMS.filter(({ item }) => !owned.has(item.id));
	const due = (await whatIsMet(missing, facts)).map(
		({ item, rule }): EarnedItem => ({ id: item.id, rule })
	);
	if (due.length === 0) {
		return [];
	}
	await ensureWallet(db, steamId, now);
	await recordEarnedItems(db, steamId, due, await facts.grantedItems(), now);
	const wallets = db.collection<StoredWallet>(COSMETIC_WALLETS);
	for (const { id } of due) {
		await wallets.updateOne(
			{ _id: steamId },
			{ $addToSet: { owned: id }, $set: { updatedAt: now } }
		);
	}
	return due.map(({ id }) => id);
}
