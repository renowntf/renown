import {
	type BattlePassDefinition,
	type BattlePassQuality,
	type BattlePassThemeId,
	battlePassProgressWith,
	effectiveTunables,
	isCosmeticSlot,
	isCurrentSeasonProgress,
	type PremiumColumnMode,
	passForSeason,
	passRewardsUpTo,
	premiumColumnOf,
	type RenownAdminConfig,
	type SeasonConfig,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import {
	COSMETIC_WALLETS,
	creditBars,
	ensureWallet,
	type StoredWallet,
} from "./bar-store";
import { REWARD_GRANTS, type StoredRewardGrant } from "./birthday-store";
import { addDutyRerolls, hasRerollRoom } from "./daily-duty-store";
import { nonNegativeNumber } from "./domain";
import { insertOnce } from "./lib/mongo-once";
import { latestServerProgress, XP_FIELDS } from "./progress-reads";
import { Database } from "./services/database";
import { seasonInForce } from "./tunables-store";

// The season pass: one level for each of the season's `passLevels` (its
// config, the one source of the pass length), a free reward on every level. The
// content and the rules are in game-data season-pass.ts, the same file the
// site has; this module keeps the claims and pays them.
//
// - The season is the one in force (resolveSeason: in automated mode a new
//   one every calendar month), and its pass is `passForSeason` of it, so the
//   theme (Foundry, Scream Fortress, Smissmas, Summer) changes by itself.
// - The pass level comes from the merc's season XP, added up over every game
//   server and the site (progress-reads.ts), on Admin's pass curve (the
//   tunables), up to the season's pass length.
// - `renown_season_pass_claims` keeps one document per merc and reward,
//   keyed steamId:rewardId (also a unique index), so a reward is claimed
//   once. Claiming again answers the same state and pays nothing.
// - Payouts go the existing ways: bars to the bar ledger (keyed
//   season-pass:<rewardId>), a Contract Reroll to the daily duty pocket (its
//   card keeps the same key), and every item to `renown_reward_grants` (keyed the same), with the items
//   that have a Locker slot added to the merc's wallet.
// - A Contract Reroll that does not fit in the pocket is refused before the
//   claim is written, so it stays on the track for later.
// - Season items carry their season and turn Vintage once it is over.
// - Free column only, and nothing is sold. The premium column (Renown Plus)
//   is the season config's switch (`premiumColumnOf`): hidden unless Admin
//   turns it on, and its rewards are refused either way while no merc can
//   have Plus.
// - `renown_season_pass_levels` keeps the level a game server last told the
//   merc about, so a level up is said in chat once.

export const SEASON_PASS_CLAIMS = "renown_season_pass_claims";
export const SEASON_PASS_LEVELS = "renown_season_pass_levels";

/**
 * The unique index of the claims: one claim per merc and reward. MongoDB
 * reads the keys of an index in the order written, so they are not sorted:
 * steamId is first because readClaims finds a merc's claims by steamId
 * alone, which only an index that starts with steamId serves, and because
 * production has the index in this order (another order would be made as a
 * second unique index beside it).
 */
// biome-ignore assist/source/useSortedKeys: index key order matters, steamId first for readClaims and to match the index production has
export const SEASON_PASS_CLAIM_INDEX = { steamId: 1, rewardId: 1 } as const;

/** Most progress rows read for one merc: one per game server. */
/** Most claims read for one merc. */
const CLAIM_LIMIT = 2000;
/** Most past items an answer lists. */
const ITEMS_MAX = 500;

export interface StoredSeasonPassClaim {
	/** steamId:rewardId */
	_id: string;
	amount: number;
	claimedAt: Date;
	cosmeticId: string | null;
	kind: string;
	label: string;
	level: number;
	/** When it was paid; null while the payout is still owed. */
	paidAt: Date | null;
	/** The quality while its season runs. */
	quality: BattlePassQuality;
	rewardId: string;
	/** The season the item is stamped with; null for bars and rerolls. */
	season: string | null;
	seasonId: string;
	seasonNumber: number;
	steamId: string;
	theme: BattlePassThemeId;
}

/** One item a merc claimed from a pass, as it stands now. */
export interface SeasonPassItem {
	cosmeticId: string;
	kind: string;
	label: string;
	quality: BattlePassQuality;
	rewardId: string;
	season: string;
}

/**
 * GET /api/renown/season-pass, and the claim answer: the shape the site's
 * season-pass-view.ts parses. The Collector's Book reads its pass stamps
 * from `items`.
 */
export interface SeasonPassAnswer {
	claimed: string[];
	/** Every pass item the merc claimed, any season, Vintage once it is over. */
	items: SeasonPassItem[];
	level: number;
	premium: boolean;
	premiumColumn: PremiumColumnMode;
	seasonId: string;
	/**
	 * False for an account without Steam: its claims answer 409 STEAM_REQUIRED
	 * (feature season-pass), so the site shows the link-Steam panel in place
	 * of the claim control and never offers a claim.
	 */
	steam: boolean;
	theme: BattlePassThemeId;
	xp: number;
	xpToNext: number;
}

export type SeasonPassRefusal = { error: string; status: 400 | 403 | 409 };

/** What a sync answer tells the game server: the pass level went up. */
export interface SeasonPassSyncNews {
	level: number;
	/** Free rewards up to the level not claimed yet. */
	waiting: number;
}

/** The season in force and its pass. */
export function currentSeasonPass(
	config: Pick<RenownAdminConfig, "season" | "tunables">,
	now: Date
): { pass: BattlePassDefinition; season: SeasonConfig } {
	const season = seasonInForce(config, now);
	return { pass: passForSeason(season), season };
}

/**
 * The pass level and XP around it, on Admin's pass curve, up to the pass's
 * own length (the season config's passLevels).
 */
function passProgress(
	config: Pick<RenownAdminConfig, "tunables">,
	pass: Pick<BattlePassDefinition, "levels">,
	xp: number
) {
	return battlePassProgressWith(xp, pass.levels, effectiveTunables(config));
}

/**
 * Whether a season is over: it is no longer the one in force, or its own
 * end date has passed. Its items are Vintage from then on.
 */
export function isSeasonOver(
	seasonId: string,
	current: Pick<SeasonConfig, "endDate" | "id">,
	now: Date
): boolean {
	if (seasonId !== current.id) {
		return true;
	}
	const end = current.endDate
		? Date.parse(`${current.endDate}T00:00:00Z`)
		: Number.NaN;
	return Number.isFinite(end) && now.getTime() >= end + 86_400_000;
}

/** The quality a claimed item shows now: Vintage after its season. */
export function claimQuality(
	claim: Pick<StoredSeasonPassClaim, "quality" | "season" | "seasonId">,
	current: Pick<SeasonConfig, "endDate" | "id">,
	now: Date
): BattlePassQuality {
	return claim.season && isSeasonOver(claim.seasonId, current, now)
		? "vintage"
		: claim.quality;
}

/** The merc's season XP from every game server and the site. */
export async function readSeasonXp(
	db: Db,
	steamId: string,
	seasonNumber: number
): Promise<number> {
	const progress = await latestServerProgress(
		db,
		steamId,
		seasonNumber,
		XP_FIELDS
	);
	return isCurrentSeasonProgress(progress?.seasonNumber, seasonNumber)
		? Math.floor(nonNegativeNumber(progress?.xp?.season))
		: 0;
}

/**
 * The merc's claims that were paid. A claim whose payout failed on the way is
 * still owed: it does not count as claimed, so the merc can claim it again
 * and claimSeasonPassReward pays what is missing.
 */
async function readClaims(
	db: Db,
	steamId: string
): Promise<StoredSeasonPassClaim[]> {
	return (await db
		.collection<StoredSeasonPassClaim>(SEASON_PASS_CLAIMS)
		.find({ paidAt: { $ne: null }, steamId })
		.limit(CLAIM_LIMIT)
		.toArray()) as StoredSeasonPassClaim[];
}

/** The pass state of a merc, or of an account with no Steam id (level 1). */
export async function readSeasonPassState(
	db: Db,
	steamId: string | null,
	config: Pick<RenownAdminConfig, "season" | "tunables">,
	now: Date
): Promise<SeasonPassAnswer> {
	const { pass, season } = currentSeasonPass(config, now);
	const [xp, claims] = await Promise.all([
		steamId ? readSeasonXp(db, steamId, season.number) : 0,
		steamId ? readClaims(db, steamId) : [],
	]);
	const progress = passProgress(config, pass, xp);
	const items: SeasonPassItem[] = [];
	for (const claim of claims) {
		if (claim.season && claim.cosmeticId && items.length < ITEMS_MAX) {
			items.push({
				cosmeticId: claim.cosmeticId,
				kind: claim.kind,
				label: claim.label,
				quality: claimQuality(claim, season, now),
				rewardId: claim.rewardId,
				season: claim.season,
			});
		}
	}
	return {
		claimed: claims
			.filter((claim) => claim.seasonId === pass.seasonId)
			.map((claim) => claim.rewardId),
		items,
		level: progress.level,
		premium: false,
		premiumColumn: premiumColumnOf(season),
		seasonId: pass.seasonId,
		steam: steamId !== null,
		theme: pass.theme,
		xp,
		xpToNext: progress.xpToNext,
	};
}

/** What a merc hears whose pocket does not take the Contract Reroll. */
function pocketFull(
	config: Pick<RenownAdminConfig, "tunables">
): SeasonPassRefusal {
	const { maxRerolls } = effectiveTunables(config).dailyDuty;
	return {
		error: `Your pocket for Contract Rerolls is full: it holds ${maxRerolls} at most. Use one on a contract, then claim this one.`,
		status: 409,
	};
}

/** What a payout reads of a reward: the pass's own, or the claim kept of it. */
type PayableReward = Pick<
	StoredSeasonPassClaim,
	"cosmeticId" | "label" | "level" | "quality" | "season"
> & { amount?: number; id: string; kind: string };

/**
 * Pays one claimed reward. Every write is keyed, so a retry pays nothing twice.
 * The claim is marked paid last, so one that fails on the way is still owed.
 * False when a Contract Reroll no longer fits: nothing is paid.
 */
export async function payClaim(
	db: Db,
	steamId: string,
	passLabel: string,
	reward: PayableReward,
	now: Date,
	config: Pick<RenownAdminConfig, "tunables">
): Promise<boolean> {
	const key = `season-pass:${reward.id}`;
	const reason = `${passLabel}, pass level ${reward.level}: ${reward.label}`;
	if (
		reward.kind === "contractReroll" &&
		!(await addDutyRerolls(
			db,
			steamId,
			key,
			reward.amount ?? 1,
			now,
			effectiveTunables(config)
		))
	) {
		// A star day filled the pocket since it was looked at.
		return false;
	}
	if (reward.kind === "bars") {
		await creditBars(db, steamId, reward.amount ?? 0, reason, key, now);
	} else {
		await insertOnce(
			db.collection<StoredRewardGrant & Record<string, unknown>>(REWARD_GRANTS),
			`${steamId}:${key}`,
			{
				amount: reward.amount ?? 0,
				at: now,
				bars: 0,
				itemId: reward.cosmeticId ?? reward.kind,
				kind: reward.kind,
				label: reward.label,
				quality: reward.quality,
				season: reward.season,
				source: "season-pass",
				steamId,
			}
		);
		// Items with a Locker slot go in the wallet, as earned items do.
		if (reward.cosmeticId && isCosmeticSlot(reward.kind)) {
			await ensureWallet(db, steamId, now);
			await db
				.collection<StoredWallet>(COSMETIC_WALLETS)
				.updateOne(
					{ _id: steamId },
					{ $addToSet: { owned: reward.cosmeticId }, $set: { updatedAt: now } }
				);
		}
	}
	await db
		.collection<StoredSeasonPassClaim>(SEASON_PASS_CLAIMS)
		.updateOne(
			{ _id: `${steamId}:${reward.id}`, paidAt: null },
			{ $set: { paidAt: now } }
		);
	return true;
}

/**
 * Claims one reward of the season in force for the merc. Null when it is
 * claimed (now or before); a refusal otherwise. Checked against the pass of
 * the season in force only, never against anything else the browser sends.
 */
export async function claimSeasonPassReward(
	db: Db,
	steamId: string,
	config: Pick<RenownAdminConfig, "season" | "tunables">,
	rewardId: string,
	now: Date
): Promise<SeasonPassRefusal | null> {
	const { pass, season } = currentSeasonPass(config, now);
	const reward = pass.rewards.find((entry) => entry.id === rewardId);
	if (!reward) {
		return { error: "No such reward this season", status: 400 };
	}
	if (reward.track !== "free") {
		return { error: "The premium column is not open", status: 403 };
	}
	const claims = db.collection<StoredSeasonPassClaim>(SEASON_PASS_CLAIMS);
	const id = `${steamId}:${reward.id}`;
	const claim = await claims.findOne({ _id: id });
	if (claim?.paidAt instanceof Date) {
		return null;
	}
	if (!claim) {
		const level = passProgress(
			config,
			pass,
			await readSeasonXp(db, steamId, season.number)
		).level;
		if (reward.level > level) {
			return { error: `Reach level ${reward.level} first`, status: 409 };
		}
	}
	// An owed claim goes on: its reroll may be in the pocket already.
	if (
		!claim &&
		reward.kind === "contractReroll" &&
		!(await hasRerollRoom(
			db,
			steamId,
			reward.amount ?? 1,
			effectiveTunables(config)
		))
	) {
		return pocketFull(config);
	}
	await insertOnce(claims, id, {
		amount: reward.amount ?? 0,
		claimedAt: now,
		cosmeticId: reward.cosmeticId,
		kind: reward.kind,
		label: reward.label,
		level: reward.level,
		paidAt: null,
		quality: reward.quality,
		rewardId: reward.id,
		season: reward.season,
		seasonId: pass.seasonId,
		seasonNumber: pass.seasonNumber,
		steamId,
		theme: pass.theme,
	});
	return (await payClaim(db, steamId, pass.label, reward, now, config))
		? null
		: pocketFull(config);
}

/**
 * The season pass part of a sync answer: the level, when it went up since a
 * game server last told the merc, and how many rewards wait. Null otherwise.
 * Only the sync that raises the stored level gets it, so chat says it once.
 */
export async function seasonPassSyncNews(
	db: Db,
	steamId: string,
	config: Pick<RenownAdminConfig, "season" | "tunables">,
	now: Date
): Promise<SeasonPassSyncNews | null> {
	if (!/^\d{17}$/.test(steamId)) {
		return null;
	}
	const { pass, season } = currentSeasonPass(config, now);
	const level = passProgress(
		config,
		pass,
		await readSeasonXp(db, steamId, season.number)
	).level;
	const levels = db.collection<{
		_id: string;
		level: number;
		seasonId: string;
		steamId: string;
		updatedAt: Date;
	}>(SEASON_PASS_LEVELS);
	const id = `${steamId}:${pass.seasonId}`;
	await insertOnce(levels, id, {
		level: 1,
		seasonId: pass.seasonId,
		steamId,
		updatedAt: now,
	});
	const raised = await levels.updateOne(
		{ _id: id, level: { $lt: level } },
		{ $set: { level, updatedAt: now } }
	);
	if (raised.modifiedCount !== 1) {
		return null;
	}
	const claimed = new Set(
		(await readClaims(db, steamId))
			.filter((claim) => claim.seasonId === pass.seasonId)
			.map((claim) => claim.rewardId)
	);
	return {
		level,
		waiting: passRewardsUpTo(pass, level).filter(
			(reward) => !claimed.has(reward.id)
		).length,
	};
}

/** Indexes for the season pass, created in the background at start. */
export const ensureSeasonPassIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run(async (db) => {
			// One claim per merc and reward, also if a key were ever built
			// another way.
			await db
				.collection(SEASON_PASS_CLAIMS)
				.createIndex(SEASON_PASS_CLAIM_INDEX, { unique: true });
			return db.collection(SEASON_PASS_LEVELS).createIndex({ steamId: 1 });
		})
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the season pass indexes")
			),
			Effect.orElseSucceed(() => "")
		);
});
