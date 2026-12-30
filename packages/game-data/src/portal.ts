// The portal payload: the public snapshot every visitor gets, and the
// signed-in merc's own part.

import { type ActivityServer, DEFAULT_ACTIVITY } from "./activity";
import type { OperationConfig, RenownAdminConfig } from "./admin-config";
import { configSeasonAt, resolveAdminConfig } from "./admin-config-resolve";
import type { AotRouteDefinition } from "./aot-routes";
import { BOT_TIERS, type BotTierDefinition } from "./bot-tiers";
import type { BountyProgress } from "./bounty-progress";
import type { ClassMasterySnapshot } from "./class-mastery";
import {
	normalizeAdminContract,
	normalizeMasteryContract,
	normalizeSeasonContract,
} from "./contract-normalize";
import {
	type PublicPortalSnapshot,
	withContractProgress,
} from "./contract-progress";
import type {
	ContractDefinition,
	MasteryContractDefinition,
	SeasonContractDefinition,
} from "./contract-types";
import {
	DEFAULT_FEATURED_EVENT,
	type FeaturedBonusEvent,
} from "./featured-event";
import { DEFAULT_LEADERBOARDS, type LeaderboardSnapshot } from "./leaderboards";
import { MODES, type ModeDefinition } from "./modes";
import { MVM_MISSIONS, type MvmMissionDefinition } from "./mvm-missions";
import {
	type ShownSeasonPassReward,
	shownSeasonPassRewards,
} from "./pass-rewards";
import { DEFAULT_STATS, type PlayerStats } from "./player-stats";
import { getPlaylistStates } from "./playlist-state";
import type { PlaylistState } from "./playlist-types";
import { DEFAULT_PROFILE, type ProfileSnapshot } from "./profile";
import { DEFAULT_PROGRESSION, type ProgressionSnapshot } from "./progression";
import { configuredAotRoutes } from "./rotation-candidates";
import {
	type DailyRotation,
	getDailyExpeditionRotations,
	getDailyMissionRotation,
	getDailyRotation,
	getWeeklyMissionRotations,
	getWeeklyRotation,
	type WeeklyRotation,
} from "./rotations";
import { DEFAULT_RUNS, type RunSession } from "./run-session";
import type { SeasonConfig } from "./season-config";
import {
	resolveSeasonalTheme,
	type SeasonalThemeDefinition,
} from "./seasonal-themes";
import { SHOP_ITEMS, SHOP_ITEMS_ON_SALE, type ShopItem } from "./shop";
import {
	SPELL_SHOP_ITEMS,
	SPELLS,
	type SpellDefinition,
	type SpellShopItem,
} from "./spells";
import {
	TOKEN_CATALOG,
	TOKEN_RECIPES,
	TOKEN_TIERS,
	type TokenDefinition,
	type TokenRecipe,
	type TokenTierDefinition,
} from "./tokens";
import { WORKSHOP_MISSIONS } from "./workshop";

/** A season medal a merc has: the contract that paid it, and its season. */
export interface SeasonMedal {
	contractId: string;
	/** The season's number. The same contract comes back every season. */
	season: number;
}

export interface PortalSnapshot {
	activity: readonly ActivityServer[];
	aotRoutes: readonly AotRouteDefinition[];
	botTiers: readonly BotTierDefinition[];
	/**
	 * The signed-in merc's counts on robot bounties and bonus objectives,
	 * which sit on no contract list. Never in an answer nobody signed in to.
	 */
	bountyProgress?: BountyProgress;
	/** The signed-in merc's class mastery ranks. Absent until the API sends it. */
	classMastery?: ClassMasterySnapshot;
	/**
	 * The missions the signed-in merc cleared in any season, by population
	 * file. Their clear contracts start over each season; this list does not.
	 * Never in an answer nobody signed in to, and absent from an older API.
	 */
	clearedMissions?: readonly string[];
	dailyExpeditions: readonly DailyRotation[];
	dailyMission: DailyRotation;
	defaultStats: PlayerStats;
	featuredEvent: FeaturedBonusEvent;
	featuredModes: readonly ModeDefinition[];
	leaderboards: LeaderboardSnapshot;
	mapContracts: readonly ContractDefinition[];
	masteryContracts: readonly MasteryContractDefinition[];
	missionCatalog: readonly MvmMissionDefinition[];
	missionContracts: readonly ContractDefinition[];
	operationConfig: OperationConfig;
	playlists: readonly PlaylistState[];
	profile: ProfileSnapshot;
	progression: ProgressionSnapshot;
	recentRuns: readonly RunSession[];
	season: SeasonConfig;
	seasonalTheme: SeasonalThemeDefinition;
	seasonContracts: readonly SeasonContractDefinition[];
	/**
	 * The season medals the signed-in merc has, of this season and earlier
	 * ones. Absent for a guest, and while the API cannot read them.
	 */
	seasonMedals?: readonly SeasonMedal[];
	/** The track; premium items only while the season shows that column. */
	seasonPassRewards: readonly ShownSeasonPassReward[];
	shopItems: readonly ShopItem[];
	/**
	 * The Smissmas contracts whose stamp the signed-in merc has, from any
	 * year. Absent for a guest, and while the API cannot read them.
	 */
	smissmasStamps?: readonly string[];
	spellShop: readonly SpellShopItem[];
	spells: readonly SpellDefinition[];
	today: DailyRotation;
	tokenCatalog: readonly TokenDefinition[];
	tokenRecipes: readonly TokenRecipe[];
	tokenTiers: readonly TokenTierDefinition[];
	/**
	 * Whether the website takes Australium bars for spell imprints. When
	 * false the Store lists the spells and their price in bars, and they are
	 * bought in the game (!armory, !spells).
	 */
	webSpellPurchases: boolean;
	week: WeeklyRotation;
	weeklyMissions: readonly WeeklyRotation[];
}

/**
 * The public portal payload: rotation, live servers, leaderboards and recent
 * matches. It never carries a signed-in player's data, so a shared cache may
 * hold it, and its contracts carry no progress field.
 */
export interface PortalBootstrap {
	generatedAt: string;
	snapshot: PublicPortalSnapshot;
}

/** A signed-in player's own data. It must never be cached or shared. */
export interface PortalPersonal {
	defaultStats: PlayerStats;
	profile: ProfileSnapshot;
	progression: ProgressionSnapshot;
}

export function getPortalSnapshot(
	date: Date,
	config?: Partial<RenownAdminConfig>
): PortalSnapshot {
	const resolved = resolveAdminConfig(config, date);
	const dailyExpeditions = getDailyExpeditionRotations(date, resolved);
	const dailyMission = getDailyMissionRotation(date, resolved);
	const weeklyMissions = getWeeklyMissionRotations(date, resolved);
	const activeAotRoutes = configuredAotRoutes(resolved);
	const enabledMaps = new Set(resolved.enabledMapIds);
	const enabledMissions = new Set(resolved.enabledMissionIds);
	const missionCatalog = [...MVM_MISSIONS, ...WORKSHOP_MISSIONS].filter(
		(mission) =>
			enabledMaps.has(mission.mapId) && enabledMissions.has(mission.popfile)
	);
	const configuredMapContractIds = new Set(
		Object.values(resolved.mapContracts).flat()
	);
	const mapContracts = resolved.contracts
		.filter(
			(contract) => contract.id && configuredMapContractIds.has(contract.id)
		)
		.map(normalizeAdminContract);
	const season = configSeasonAt(resolved, date);
	// The holiday contracts join the season board on the API, which knows
	// whether Admin turned the holiday on (smissmas-store.ts).
	const seasonalTheme = resolveSeasonalTheme(season, date);
	// Contract progress is the merc's own: none here, so 0 on every contract,
	// whatever the definitions or a stored config carry.
	return withContractProgress({
		activity: DEFAULT_ACTIVITY,
		aotRoutes: activeAotRoutes,
		botTiers: BOT_TIERS,
		dailyExpeditions,
		dailyMission,
		defaultStats: DEFAULT_STATS,
		featuredEvent: resolved.featuredEvent ?? DEFAULT_FEATURED_EVENT,
		featuredModes: MODES,
		leaderboards: DEFAULT_LEADERBOARDS,
		mapContracts,
		masteryContracts: resolved.masteryContracts.map(normalizeMasteryContract),
		missionCatalog,
		missionContracts: resolved.contracts.map(normalizeAdminContract),
		operationConfig: resolved.operation,
		playlists: getPlaylistStates(date, resolved),
		profile: DEFAULT_PROFILE,
		progression: DEFAULT_PROGRESSION,
		recentRuns: DEFAULT_RUNS,
		season,
		seasonalTheme,
		seasonContracts: resolved.seasonContracts.map(normalizeSeasonContract),
		seasonPassRewards: shownSeasonPassRewards(
			resolved.seasonPassRewards,
			season
		),
		shopItems: SHOP_ITEMS.filter((item) => SHOP_ITEMS_ON_SALE.has(item.slug)),
		spellShop: SPELL_SHOP_ITEMS,
		spells: SPELLS,
		today: dailyExpeditions[0] ?? getDailyRotation(date),
		tokenCatalog: TOKEN_CATALOG,
		tokenRecipes: TOKEN_RECIPES,
		tokenTiers: TOKEN_TIERS,
		webSpellPurchases: false,
		week: weeklyMissions[0] ?? getWeeklyRotation(date),
		weeklyMissions,
	});
}
