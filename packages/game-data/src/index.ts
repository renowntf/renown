import type { ClassMasterySnapshot } from "./class-mastery";
import type { MvmMissionDefinition } from "./mvm-missions";
import {
	MVM_MAP_CONTRACTS,
	MVM_MISSION_CONTRACTS,
	MVM_MISSIONS,
} from "./mvm-missions";
import {
	enabledWorkshopMissions,
	findWorkshopMap,
	WORKSHOP_MISSIONS,
	withWorkshopContracts,
	workshopCredit,
} from "./workshop";

export * from "./achievement-progress";
export * from "./achievements";
export * from "./class-mastery";
export * from "./class-mastery-contracts";
export * from "./collector-level";
export * from "./contract-points";
export * from "./debrief";
export * from "./live-match";
export * from "./mvm-robots";
export * from "./party";
export * from "./recruitment";
export * from "./robot-log";
export * from "./showcase";
export * from "./timer";
export * from "./trading";
export * from "./workshop";
export {
	MVM_MAP_CONTRACTS,
	MVM_MISSION_CONTRACTS,
	MVM_MISSIONS,
} from "./mvm-missions";

export type GameModeId = "rift" | "expedition" | "aot";
export type ContractCadence = "daily" | "weekly" | "season" | "loop";
export type WeaponSlot = "primary" | "secondary" | "melee";
export type BotTier =
	| "civilian"
	| "freelance"
	| "mercenary"
	| "commando"
	| "assassin"
	| "elite";
export type TokenTier = "freelance" | "mercenary" | "commando" | "elite";
export type TokenKind = "class" | "weapon";
export type SpellId =
	| "fireball"
	| "bats"
	| "healing_aura"
	| "meteor_shower"
	| "teleport"
	| "invisibility"
	| "plague"
	| "skeleton_horde";

export type StatKey =
	| "kills"
	| "deaths"
	| "assists"
	| "damage"
	| "healing"
	| "buildingsBuilt"
	| "buildingsDestroyed"
	| "robotsKilled"
	| "giantsKilled"
	| "tanksDestroyed"
	| "sentryBustersDestroyed"
	| "creditsCollected"
	| "wavesCleared"
	| "revives"
	| "bossDamage"
	| "bombResets"
	| "headshots"
	| "backstabs"
	| "captures"
	| "damageTaken"
	| "timePlayedSeconds"
	| "bestWave"
	| "missionsCompleted"
	| "ducksEarned"
	// Extraction (Expeditions): times extracted, bonus XP taken out in total,
	// and the largest haul taken out at once.
	| "extractions"
	| "haulBanked"
	| "bestHaul";

export type RenownEventName =
	| "player_death"
	| "player_hurt"
	| "player_healed"
	| "object_destroyed"
	| "player_builtobject"
	| "mvm_pickup_currency"
	| "mvm_wave_complete"
	| "mvm_mission_complete"
	| "mvm_bomb_reset_by_player"
	| "mvm_tank_destroyed_by_players"
	| "mvm_kill_robot_delivering_bomb"
	| "mvm_sentrybuster_detonate"
	| "mvm_begin_wave"
	| "revive_player_complete"
	| "teamplay_point_captured";

export type PlayerStats = Readonly<Record<StatKey, number>>;

export interface ProgressionSnapshot {
	bestWave: number;
	careerGrade: CasualGrade;
	careerLevel: number;
	careerRank: number;
	careerTier: number;
	careerXp: number;
	careerXpForLevel: number;
	careerXpToNext: number;
	duckPassLevel: number;
	duckPassMaxLevel: number;
	ducks: number;
	missionsCompleted: number;
	seasonGrade: CasualGrade;
	seasonLevel: number;
	seasonPassLevel: number;
	seasonPassLevelCount: number;
	seasonPassMaxLevel: number;
	seasonTier: number;
	seasonXp: number;
	seasonXpForLevel: number;
	seasonXpToNext: number;
	spellShards: number;
	teamSupportXp: number;
	timePlayedSeconds: number;
	weeklyBoostMultiplier: number;
	weeklyBoostUnlocked: boolean;
	weeklyBoostXpBank: number;
	weeklyBoostXpUsed: number;
	weeklyDailyStreak: number;
	weeklyDailyStreakGoal: number;
}

export interface SeasonConfig {
	endDate: string | null;
	id: string;
	label: string;
	number: number;
	passLevels: number;
	startDate: string;
}

export type SeasonalThemeId = "foundry" | "halloween" | "summer" | "winter";

export type CasualGrade =
	| "Civilian"
	| "Freelance"
	| "Mercenary"
	| "Commando"
	| "Assassin"
	| "Elite";

export interface SeasonalThemeDefinition {
	announcement: string;
	backgroundImageUrl: string;
	characterImageUrl: string;
	holiday: "Halloween" | "Summer" | "Winter" | null;
	id: SeasonalThemeId;
	label: string;
}

export interface CasualBadgeAsset {
	grade: string;
	imageUrl: string;
	sourceUrl: string;
	tier: number;
}

export interface SeasonLevelBadge extends CasualBadgeAsset {
	level: number;
}

export interface LeaderboardEntry {
	displayName: string;
	mapId?: string;
	mode?: GameModeId;
	rank: number;
	unit: string;
	value: number;
}

export interface LeaderboardSnapshot {
	career: readonly LeaderboardEntry[];
	mission: readonly LeaderboardEntry[];
	season: readonly LeaderboardEntry[];
	wave: readonly LeaderboardEntry[];
}

export interface FeaturedBonusEvent {
	description: string;
	endsAt: string;
	id: string;
	label: string;
	mapId: string;
	mode: GameModeId;
	multiplier: number;
}

export interface ProfileStatDisplay {
	key: StatKey;
	label: string;
	requirement: string;
	unlocked: boolean;
}

export interface ProfileSnapshot {
	badges: readonly string[];
	currentActivity: {
		serverId: string;
		serverLabel: string;
		mapId: string;
		mode: GameModeId;
		mission: string;
		status: string;
	} | null;
	displayName: string;
	equippedSpell: SpellId | null;
	online: boolean;
	ownedSpellItems: readonly string[];
	spellShards: number;
	spellTokens: readonly SpellId[];
	statDisplays: readonly ProfileStatDisplay[];
	title: string;
	/**
	 * Upgrade tokens the player holds, as the game server last reported them.
	 * The key is `class:<tier>:<class>` or `weapon:<tier>:<slot>`, for example
	 * `class:freelance:soldier`. Only tokens the player has are listed.
	 */
	tokens: Readonly<Record<string, number>>;
}

export interface ActivityServer {
	connectAddress: string | null;
	id: string;
	label: string;
	mapId: string;
	maxPlayers: number;
	members: readonly { displayName: string; status: string }[];
	mission: string;
	mode: GameModeId;
	/** The playlist the server runs; absent on servers older than playlists. */
	playlistId?: PlaylistId;
	players: number;
	status: "live" | "starting" | "quiet";
}

export interface RunSession {
	completed: boolean;
	displayName: string;
	ducksEarned: number;
	durationSeconds: number;
	id: string;
	mapId: string;
	mission: string;
	mode: GameModeId;
	serverLabel: string;
	stars: number;
	stats?: PlayerStats;
	wave: number;
	waveStars: readonly number[];
}

export interface ModeDefinition {
	accent: "red" | "blue" | "gold";
	cadence: string;
	description: string;
	eyebrow: string;
	id: GameModeId;
	label: string;
	objective: string;
	playerCount: string;
}

export interface MapDefinition {
	id: string;
	label: string;
	modes: readonly GameModeId[];
	origin: string;
	source: "official" | "workshop" | "standard";
	threat: string;
}

export interface AotRouteDefinition {
	description: string;
	id: string;
	label: string;
	mapId: string;
	objective: string;
	popfile: string;
	sourceUrl: string;
	waves: number;
}

export interface ContractReward {
	badge: string;
	bonusXp: number;
	cosmetic: string;
	title: string;
}

export interface ContractDefinition {
	actorField?: "all" | "player";
	actorType?: "auto" | "index" | "userid" | "team";
	amountField?: string;
	cadence: ContractCadence;
	description: string;
	event?: string;
	filters?: Readonly<Record<string, string>>;
	goal: number;
	id: string;
	mapId: string;
	mission?: string;
	mode: GameModeId;
	/** Set on a bonus objective: the id of its contract. */
	parent?: string;
	/** What one count adds. Default 1. */
	points?: number;
	progress: number;
	reward: ContractReward;
	statKey: StatKey;
	title: string;
}

export interface SeasonContractDefinition extends ContractDefinition {
	badge: string;
	season: string;
}

export interface MasteryContractDefinition extends ContractDefinition {
	bonusXp: number;
	className: string;
	masteryLevel: number;
	weaponName: string;
}

export interface BotTierDefinition {
	color: string;
	colorName: string;
	healthMultiplier: number;
	id: BotTier;
	label: string;
	lootMultiplier: number;
	scale: number;
	tokenChance: number;
}

export interface TokenTierDefinition {
	color: string;
	id: TokenTier;
	inputCount: number;
	inputTier: TokenTier | null;
	label: string;
	scale: number;
}

export interface TokenDefinition {
	className: string;
	effect: string;
	id: string;
	kind: TokenKind;
	label: string;
	size: number;
	slot: WeaponSlot | null;
	tier: TokenTier;
	weaponName: string;
}

export interface TokenRecipe {
	className: string;
	effect: string;
	id: string;
	inputCount: number;
	kind: TokenKind;
	label: string;
	slot: WeaponSlot | null;
	sourceTier: TokenTier;
	targetTier: TokenTier;
	weaponName: string;
}

export interface SpellDefinition {
	effect: string;
	id: SpellId;
	label: string;
	tokenDrop: string;
}

export interface SpellShopItem {
	attributeName: string;
	costSpellShards: number;
	description: string;
	id: string;
	label: string;
	spellId: SpellId | null;
	targetSlot: "primary" | "secondary" | "melee" | "any";
}

export interface DuckPassReward {
	ducksRequired: number;
	elite: boolean;
	level: number;
	reward: string;
}

export type PassRewardKind =
	| "aura"
	| "badge"
	| "banner"
	| "emote"
	| "sheen"
	| "title"
	| "trail";

export interface PassRewardItem {
	id: string;
	kind: PassRewardKind;
	label: string;
}

export interface SeasonPassReward {
	free: PassRewardItem;
	level: number;
	premium: PassRewardItem;
}

export interface OperationConfig {
	dailyExpeditionCount: number;
	dailyResetHourUtc: number;
	maxPlayers: number;
	minPlayers: number;
	rotationPool: "aot" | "mixed" | "stock";
	weeklyMissionCount: number;
	weeklyResetDayUtc: number;
}

export interface AdminContractDefinition {
	actorField?: string;
	actorType?: "auto" | "index" | "userid" | "team";
	amountField?: string;
	badge?: string;
	bonusXp?: number;
	cadence?: ContractCadence;
	className?: string;
	description?: string;
	displayName?: string;
	event?: string;
	filters?: Readonly<Record<string, string>>;
	goal?: number;
	id?: string;
	map?: string;
	mapId?: string;
	masteryLevel?: number;
	mission?: string;
	mode?: GameModeId | "any";
	parent?: string;
	points?: number;
	progress?: number;
	reward?: ContractReward;
	rewards?: ContractReward;
	season?: string;
	statKey?: StatKey;
	target?: number;
	title?: string;
	weaponName?: string;
}

export interface RenownAdminConfig {
	contracts: readonly AdminContractDefinition[];
	duckPassRewards: readonly DuckPassReward[];
	enabledAotRouteIds: readonly string[];
	enabledMapIds: readonly string[];
	enabledMissionIds: readonly string[];
	/** Playlists shown and served; empty or absent means all of them. */
	enabledPlaylistIds?: readonly PlaylistId[];
	featuredEvent: FeaturedBonusEvent | null;
	mapContracts: Readonly<Record<string, readonly string[]>>;
	masteryContracts: readonly AdminContractDefinition[];
	operation: OperationConfig;
	season: SeasonConfig;
	seasonContracts: readonly AdminContractDefinition[];
	seasonPassRewards: readonly SeasonPassReward[];
}

interface ShopItemBase {
	badge: string;
	description: string;
	id: string;
	name: string;
	price: string;
	slug: string;
}

export type ShopItem =
	| (ShopItemBase & { kind: "subscription" | "season-pass" | "cosmetic" })
	| (ShopItemBase & { kind: "australium"; bars: number });

export interface DailyRotation {
	aotRoute?: AotRouteDefinition;
	contract: ContractDefinition;
	dateKey: string;
	label: string;
	map: MapDefinition;
	mode: GameModeId;
}

export interface WeeklyRotation {
	aotRoute?: AotRouteDefinition;
	label: string;
	map: MapDefinition;
	mission: ContractDefinition;
	mode: GameModeId;
	rift: ContractDefinition;
	weekKey: string;
}

export interface PortalSnapshot {
	activity: readonly ActivityServer[];
	/** The signed-in merc's class mastery ranks. Absent until the API sends it. */
	classMastery?: ClassMasterySnapshot;
	aotRoutes: readonly AotRouteDefinition[];
	botTiers: readonly BotTierDefinition[];
	dailyExpeditions: readonly DailyRotation[];
	dailyMission: DailyRotation;
	defaultStats: PlayerStats;
	duckPassRewards: readonly DuckPassReward[];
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
	seasonPassRewards: readonly SeasonPassReward[];
	shopItems: readonly ShopItem[];
	spellShop: readonly SpellShopItem[];
	/**
	 * Whether the website can sell spell imprints. False where the game
	 * server is the only place that keeps the Spell Shard balance: there the
	 * Store lists the spells and their cost, and they are bought in the game.
	 */
	webSpellPurchases: boolean;
	spells: readonly SpellDefinition[];
	today: DailyRotation;
	tokenCatalog: readonly TokenDefinition[];
	tokenRecipes: readonly TokenRecipe[];
	tokenTiers: readonly TokenTierDefinition[];
	week: WeeklyRotation;
	weeklyMissions: readonly WeeklyRotation[];
}

/**
 * The public portal payload: rotation, live servers, leaderboards and recent
 * matches. It never carries a signed-in player's data, so a shared cache may
 * hold it.
 */
export interface PortalBootstrap {
	generatedAt: string;
	snapshot: PortalSnapshot;
}

/** A signed-in player's own data. It must never be cached or shared. */
export interface PortalPersonal {
	defaultStats: PlayerStats;
	profile: ProfileSnapshot;
	progression: ProgressionSnapshot;
}

export const SUPPORTED_RENOWN_EVENTS = [
	"player_death",
	"player_hurt",
	"player_healed",
	"object_destroyed",
	"player_builtobject",
	"mvm_pickup_currency",
	"mvm_wave_complete",
	"mvm_mission_complete",
	"mvm_bomb_reset_by_player",
	"mvm_tank_destroyed_by_players",
	"mvm_kill_robot_delivering_bomb",
	"mvm_sentrybuster_detonate",
	"mvm_begin_wave",
	"revive_player_complete",
	"teamplay_point_captured",
] as const satisfies readonly RenownEventName[];

export const MODES = [
	{
		accent: "red",
		cadence: "Rotates every Tuesday",
		description:
			"Map-specific attack waves with a named boss and a clean finish line.",
		eyebrow: "Weekly Mission",
		id: "rift",
		label: "Missions",
		objective: "Hold the hatch through 8 waves",
		playerCount: "1-10 mercs",
	},
	{
		accent: "blue",
		cadence: "Daily featured map",
		description:
			"Endless pressure with no bomb objective, looping team contracts, and an invisible Player Destruction flag that can teleport to a random merc.",
		eyebrow: "Infinite waves",
		id: "expedition",
		label: "Expedition",
		objective: "Survive as long as you can",
		playerCount: "1-10 mercs",
	},
] as const satisfies readonly ModeDefinition[];

export const MAPS = [
	{
		id: "mvm_rottenburg",
		label: "Rottenburg",
		modes: ["rift", "expedition"],
		origin: "Badlands",
		source: "official",
		threat: "Narrow streets, long sightlines",
	},
	{
		id: "mvm_mannworks",
		label: "Mannworks",
		modes: ["rift", "expedition"],
		origin: "Mann Co. Industrial",
		source: "official",
		threat: "Two-lane hatch pressure",
	},
	{
		id: "mvm_coaltown",
		label: "Coaltown",
		modes: ["rift", "expedition"],
		origin: "Coal Town",
		source: "official",
		threat: "Fast flank rotations",
	},
	{
		id: "mvm_bigrock",
		label: "Bigrock",
		modes: ["rift", "expedition"],
		origin: "Badlands Quarry",
		source: "official",
		threat: "Open arena, giant pushes",
	},
	{
		id: "mvm_mannhattan",
		label: "Mannhattan",
		modes: ["rift", "expedition"],
		origin: "Teufort Metro",
		source: "official",
		threat: "Gate control and bomb lanes",
	},
	{
		id: "mvm_decoy",
		label: "Decoy",
		modes: ["rift", "expedition"],
		origin: "Teufort Outskirts",
		source: "official",
		threat: "Split spawns and cover",
	},
	{
		id: "mvm_ghost_town",
		label: "Ghost Town",
		modes: ["rift", "expedition"],
		origin: "Ghost Town",
		source: "official",
		threat: "Endless route pressure",
	},
	{
		id: "mvm_steeltrap",
		label: "Steel Trap",
		modes: ["rift", "expedition"],
		origin: "Community workshop staging",
		source: "workshop",
		threat: "Tight corners and tanks",
	},
	{
		id: "mvm_goldshade",
		label: "Goldshade",
		modes: ["rift", "expedition"],
		origin: "Community workshop",
		source: "workshop",
		threat: "Workshop remix, vertical cover",
	},
	{
		id: "mvm_hideout",
		label: "Hideout",
		modes: ["rift", "expedition"],
		origin: "Community workshop",
		source: "workshop",
		threat: "Layered corridors",
	},
	{
		id: "mvm_doublecross",
		label: "Doublecross",
		modes: ["rift", "expedition"],
		origin: "Community workshop",
		source: "workshop",
		threat: "Crossfire and bridge control",
	},
	{
		id: "cp_badlands",
		label: "Badlands",
		modes: ["rift", "expedition"],
		origin: "Teufort",
		source: "standard",
		threat: "Objective chain and breach points",
	},
	{
		id: "cp_foundry",
		label: "Foundry",
		modes: ["rift", "expedition"],
		origin: "Coal belt",
		source: "standard",
		threat: "Industrial lanes and control-point pressure",
	},
	{
		id: "koth_viaduct",
		label: "Viaduct",
		modes: ["rift", "expedition"],
		origin: "Arctic",
		source: "standard",
		threat: "Open point, sudden flanks",
	},
	{
		id: "pl_upward",
		label: "Upward",
		modes: ["rift", "expedition"],
		origin: "Badlands",
		source: "standard",
		threat: "Payload route invasion",
	},
	{
		id: "ctf_2fort",
		label: "2Fort",
		modes: ["rift", "expedition"],
		origin: "Teufort",
		source: "standard",
		threat: "Crossfire, intel rooms, and bridge pressure",
	},
] as const satisfies readonly MapDefinition[];

const AOT_POPFILE_REPOSITORY =
	"https://github.com/AttackOnTeufort/AOT/blob/master/aot/assets/_popfiles/output";

export const AOT_ROUTES: readonly AotRouteDefinition[] = [
	{
		description:
			"Control-point breach route with a heavy final push through Badlands.",
		id: "badlands-machine-massacre",
		label: "Machine Massacre",
		mapId: "cp_badlands",
		objective: "Hold the control points through the breach",
		popfile: "cp_badlands_adv_machine_massacre",
		sourceUrl: `${AOT_POPFILE_REPOSITORY}/cp_badlands_adv_machine_massacre.pop`,
		waves: 7,
	},
	{
		description:
			"Foundry control-point defense with a hard armored wave at the end.",
		id: "foundry-bone-shaker",
		label: "Bone Shaker",
		mapId: "cp_foundry",
		objective: "Keep the Foundry line from collapsing",
		popfile: "cp_foundry_adv_bone_shaker",
		sourceUrl: `${AOT_POPFILE_REPOSITORY}/cp_foundry_adv_bone_shaker.pop`,
		waves: 8,
	},
	{
		description:
			"Viaduct point pressure turned into a long-form robot survival run.",
		id: "viaduct-cataclysm",
		label: "Cataclysm",
		mapId: "koth_viaduct",
		objective: "Own the point while the invasion escalates",
		popfile: "koth_viaduct_exp_cataclysm",
		sourceUrl: `${AOT_POPFILE_REPOSITORY}/koth_viaduct_exp_cataclysm.pop`,
		waves: 7,
	},
	{
		description:
			"Payload-route invasion built for moving fights and split defenses.",
		id: "upward-big-apple-barricade",
		label: "Big Apple Barricade",
		mapId: "pl_upward",
		objective: "Stop the payload route from being overrun",
		popfile: "pl_upward_int_big_apple_barricade",
		sourceUrl: `${AOT_POPFILE_REPOSITORY}/pl_upward_int_big_apple_barricade.pop`,
		waves: 6,
	},
	{
		description:
			"Two-fort crossfire with escalating robot lanes and no safe intel room.",
		id: "twofort-overclock",
		label: "Overclock",
		mapId: "ctf_2fort",
		objective: "Break the two-fort crossfire before the core falls",
		popfile: "ctf_2fort_adv_overclock",
		sourceUrl: `${AOT_POPFILE_REPOSITORY}/ctf_2fort_adv_overclock.pop`,
		waves: 6,
	},
] as const;

export const BOT_TIERS = [
	{
		color: "#b0c3d9",
		colorName: "pale steel",
		healthMultiplier: 0.75,
		id: "civilian",
		label: "Civilian",
		lootMultiplier: 0.75,
		scale: 0.9,
		tokenChance: 1,
	},
	{
		color: "#5e98d9",
		colorName: "steel blue",
		healthMultiplier: 1,
		id: "freelance",
		label: "Freelance",
		lootMultiplier: 1,
		scale: 1,
		tokenChance: 4,
	},
	{
		color: "#4b69ff",
		colorName: "signal blue",
		healthMultiplier: 1.5,
		id: "mercenary",
		label: "Mercenary",
		lootMultiplier: 1.75,
		scale: 1.15,
		tokenChance: 9,
	},
	{
		color: "#8847ff",
		colorName: "violet",
		healthMultiplier: 2.25,
		id: "commando",
		label: "Commando",
		lootMultiplier: 3,
		scale: 1.32,
		tokenChance: 17,
	},
	{
		color: "#d32ce6",
		colorName: "magenta",
		healthMultiplier: 3.5,
		id: "assassin",
		label: "Assassin",
		lootMultiplier: 5,
		scale: 1.58,
		tokenChance: 32,
	},
	{
		color: "#eb4b4b",
		colorName: "signal red",
		healthMultiplier: 5.5,
		id: "elite",
		label: "Elite",
		lootMultiplier: 9,
		scale: 2,
		tokenChance: 60,
	},
] as const satisfies readonly BotTierDefinition[];

export const TOKEN_TIERS = [
	{
		color: "#5e98d9",
		id: "freelance",
		inputCount: 0,
		inputTier: null,
		label: "Freelance",
		scale: 1,
	},
	{
		color: "#4b69ff",
		id: "mercenary",
		inputCount: 20,
		inputTier: "freelance",
		label: "Mercenary",
		scale: 1.15,
	},
	{
		color: "#8847ff",
		id: "commando",
		inputCount: 10,
		inputTier: "mercenary",
		label: "Commando",
		scale: 1.32,
	},
	{
		color: "#eb4b4b",
		id: "elite",
		inputCount: 5,
		inputTier: "commando",
		label: "Elite",
		scale: 1.58,
	},
] as const satisfies readonly TokenTierDefinition[];

const TOKEN_CLASSES = [
	"Scout",
	"Soldier",
	"Pyro",
	"Demoman",
	"Heavy",
	"Engineer",
	"Medic",
	"Sniper",
	"Spy",
] as const;
export const TOKEN_CATALOG: readonly TokenDefinition[] = TOKEN_CLASSES.flatMap(
	(className) =>
		TOKEN_TIERS.map((tier) => ({
			className,
			effect: `${tier.label} class upgrade tier for ${className}`,
			id: `class-${className.toLowerCase()}-${tier.id}`,
			kind: "class" as const,
			label: `${className} ${tier.label} token`,
			size: tier.scale,
			slot: null,
			tier: tier.id,
			weaponName: `${className} class upgrade`,
		}))
);

export const TOKEN_RECIPES: readonly TokenRecipe[] = [
	{
		className: "Scout",
		effect: "Extend Scattergun MvM upgrades",
		id: "scout-primary-token",
		inputCount: 20,
		kind: "weapon",
		label: "Scattergun token",
		slot: "primary",
		sourceTier: "freelance",
		targetTier: "mercenary",
		weaponName: "Scattergun",
	},
	{
		className: "Soldier",
		effect: "Extend Buff Banner MvM upgrades",
		id: "soldier-secondary-token",
		inputCount: 10,
		kind: "weapon",
		label: "Banner token",
		slot: "secondary",
		sourceTier: "mercenary",
		targetTier: "commando",
		weaponName: "Buff Banner",
	},
	{
		className: "Pyro",
		effect: "Extend Powerjack MvM upgrades",
		id: "pyro-melee-token",
		inputCount: 5,
		kind: "weapon",
		label: "Powerjack token",
		slot: "melee",
		sourceTier: "commando",
		targetTier: "elite",
		weaponName: "Powerjack",
	},
	{
		className: "Medic",
		effect: "Extend Medi Gun MvM upgrades",
		id: "medic-secondary-token",
		inputCount: 20,
		kind: "weapon",
		label: "Medi Gun token",
		slot: "secondary",
		sourceTier: "freelance",
		targetTier: "mercenary",
		weaponName: "Medi Gun",
	},
];

export const SPELLS: readonly SpellDefinition[] = [
	{
		effect: "Launch a burning projectile",
		id: "fireball",
		label: "Fireball",
		tokenDrop: "fireball",
	},
	{
		effect: "Summon a swarm around the target",
		id: "bats",
		label: "Bats",
		tokenDrop: "bats",
	},
	{
		effect: "Regenerate nearby mercs",
		id: "healing_aura",
		label: "Healing Aura",
		tokenDrop: "healing-aura",
	},
	{
		effect: "Call down an area burst",
		id: "meteor_shower",
		label: "Meteor Shower",
		tokenDrop: "meteor-shower",
	},
	{
		effect: "Blink to a safe route marker",
		id: "teleport",
		label: "Teleport",
		tokenDrop: "teleport",
	},
	{
		effect: "Fade from enemy attention",
		id: "invisibility",
		label: "Invisibility",
		tokenDrop: "invisibility",
	},
	{
		effect: "Spread a damage-over-time curse",
		id: "plague",
		label: "Plague",
		tokenDrop: "plague",
	},
	{
		effect: "Summon temporary skeleton allies",
		id: "skeleton_horde",
		label: "Skeleton Horde",
		tokenDrop: "skeleton-horde",
	},
];

export const SPELL_SHOP_ITEMS: readonly SpellShopItem[] = [
	{
		attributeName: "spell: fireball",
		costSpellShards: 40,
		description:
			"Apply the Fireball Halloween spell attribute to one weapon lane.",
		id: "spell-fireball",
		label: "Fireball imprint",
		spellId: "fireball",
		targetSlot: "any",
	},
	{
		attributeName: "spell: bats",
		costSpellShards: 45,
		description: "Apply the Bats Halloween spell attribute to one weapon lane.",
		id: "spell-bats",
		label: "Bats imprint",
		spellId: "bats",
		targetSlot: "any",
	},
	{
		attributeName: "spell: healing aura",
		costSpellShards: 55,
		description:
			"Apply a Healing Aura Halloween spell attribute to one weapon lane.",
		id: "spell-healing-aura",
		label: "Healing Aura imprint",
		spellId: "healing_aura",
		targetSlot: "any",
	},
	{
		attributeName: "spell: meteor shower",
		costSpellShards: 65,
		description:
			"Apply the Meteor Shower Halloween spell attribute to one weapon lane.",
		id: "spell-meteor-shower",
		label: "Meteor Shower imprint",
		spellId: "meteor_shower",
		targetSlot: "any",
	},
	{
		attributeName: "spell: teleport",
		costSpellShards: 60,
		description:
			"Apply the Teleport Halloween spell attribute to one weapon lane.",
		id: "spell-teleport",
		label: "Teleport imprint",
		spellId: "teleport",
		targetSlot: "any",
	},
	{
		attributeName: "spell: invisibility",
		costSpellShards: 70,
		description:
			"Apply the Invisibility Halloween spell attribute to one weapon lane.",
		id: "spell-invisibility",
		label: "Invisibility imprint",
		spellId: "invisibility",
		targetSlot: "any",
	},
	{
		attributeName: "spell: plague",
		costSpellShards: 75,
		description:
			"Apply the Plague Halloween spell attribute to one weapon lane.",
		id: "spell-plague",
		label: "Plague imprint",
		spellId: "plague",
		targetSlot: "any",
	},
	{
		attributeName: "spell: skeleton horde",
		costSpellShards: 85,
		description:
			"Apply the Skeleton Horde Halloween spell attribute to one weapon lane.",
		id: "spell-skeleton-horde",
		label: "Skeleton Horde imprint",
		spellId: "skeleton_horde",
		targetSlot: "any",
	},
	{
		attributeName: "turn to gold on kill",
		costSpellShards: 120,
		description:
			"A cosmetic gold-on-kill finish. It never changes damage or loot.",
		id: "golden-finish",
		label: "Golden finish",
		spellId: null,
		targetSlot: "melee",
	},
];

export const DUCK_PASS_REWARDS: readonly DuckPassReward[] = [
	{ ducksRequired: 5, elite: false, level: 1, reward: "Duckling title" },
	{
		ducksRequired: 15,
		elite: true,
		level: 2,
		reward: "Elite Freelance weapon token",
	},
	{ ducksRequired: 30, elite: false, level: 3, reward: "Golden quack badge" },
	{
		ducksRequired: 50,
		elite: true,
		level: 4,
		reward: "Elite Commando class token",
	},
	{ ducksRequired: 75, elite: false, level: 5, reward: "Five-star banner" },
	{
		ducksRequired: 105,
		elite: true,
		level: 6,
		reward: "Elite weapon token choice",
	},
];

// Valve's extracted Casual badge art is published on the official TF2 Wiki.
// The wiki has the prestige shells for tiers 2–8; Season 0 uses those shells
// as visual milestones while keeping its own 100-level progression.
export const CASUAL_BADGE_ASSETS: readonly CasualBadgeAsset[] = [
	{
		grade: "Casual tier",
		imageUrl:
			"https://wiki.teamfortress.com/w/images/7/70/Casual_Mode_Tier2.png",
		sourceUrl: "https://wiki.teamfortress.com/wiki/File:Casual_Mode_Tier2.png",
		tier: 2,
	},
	{
		grade: "Casual tier",
		imageUrl:
			"https://wiki.teamfortress.com/w/images/4/49/Casual_Mode_Tier3.png",
		sourceUrl: "https://wiki.teamfortress.com/wiki/File:Casual_Mode_Tier3.png",
		tier: 3,
	},
	{
		grade: "Casual tier",
		imageUrl:
			"https://wiki.teamfortress.com/w/images/6/60/Casual_Mode_Tier4.png",
		sourceUrl: "https://wiki.teamfortress.com/wiki/File:Casual_Mode_Tier4.png",
		tier: 4,
	},
	{
		grade: "Casual tier",
		imageUrl:
			"https://wiki.teamfortress.com/w/images/2/22/Casual_Mode_Tier5.png",
		sourceUrl: "https://wiki.teamfortress.com/wiki/File:Casual_Mode_Tier5.png",
		tier: 5,
	},
	{
		grade: "Casual tier",
		imageUrl:
			"https://wiki.teamfortress.com/w/images/d/d4/Casual_Mode_Tier6.png",
		sourceUrl: "https://wiki.teamfortress.com/wiki/File:Casual_Mode_Tier6.png",
		tier: 6,
	},
	{
		grade: "Casual tier",
		imageUrl:
			"https://wiki.teamfortress.com/w/images/7/74/Casual_Mode_Tier7.png",
		sourceUrl: "https://wiki.teamfortress.com/wiki/File:Casual_Mode_Tier7.png",
		tier: 7,
	},
	{
		grade: "Casual tier",
		imageUrl:
			"https://wiki.teamfortress.com/w/images/b/b2/Casual_Mode_Tier8.png",
		sourceUrl: "https://wiki.teamfortress.com/wiki/File:Casual_Mode_Tier8.png",
		tier: 8,
	},
];

const SEASON_BADGE_GRADES = [
	"Civilian Grade",
	"Freelance Grade",
	"Mercenary Grade",
	"Commando Grade",
] as const;

export function getSeasonLevelBadge(level: number): SeasonLevelBadge {
	const safeLevel = Math.min(100, Math.max(1, Math.floor(level)));
	// The Season 0 pass uses the exact 25-level Casual grade bands. The
	// official wiki does not publish a Tier 1 shell, so the Civilian band uses
	// the lowest available Tier 2 artwork and then advances one shell per band.
	const badgeTier = Math.min(8, 2 + Math.floor((safeLevel - 1) / 25));
	const asset = CASUAL_BADGE_ASSETS.find((entry) => entry.tier === badgeTier);
	if (!asset) {
		throw new Error(
			`Casual badge asset is not registered for tier ${badgeTier}`
		);
	}
	return {
		...asset,
		grade:
			SEASON_BADGE_GRADES[Math.min(3, Math.floor((safeLevel - 1) / 25))] ??
			SEASON_BADGE_GRADES[0],
		level: safeLevel,
	};
}

function createAotRouteContract(
	route: AotRouteDefinition,
	cadence: "daily" | "weekly",
	mode: "rift" | "expedition",
	label: string
): ContractDefinition {
	return {
		actorField: "all",
		actorType: "index",
		amountField: "",
		cadence,
		description: `${route.label}: ${route.description}`,
		event: "mvm_wave_complete",
		filters: {},
		goal: route.waves,
		id: `${cadence}-aot-${route.id}-${mode}`,
		mapId: route.mapId,
		mission: route.popfile,
		mode,
		progress: 0,
		reward: { badge: "", bonusXp: 0, cosmetic: "", title: "" },
		statKey: "wavesCleared",
		title: label,
	};
}

export const AOT_ROUTE_CONTRACTS: readonly ContractDefinition[] =
	AOT_ROUTES.flatMap((route) => [
		createAotRouteContract(
			route,
			"daily",
			"expedition",
			`${route.label} · Expedition`
		),
		createAotRouteContract(route, "daily", "rift", route.label),
		createAotRouteContract(route, "weekly", "rift", `${route.label} · Weekly`),
	]);

export const CONTRACTS: readonly ContractDefinition[] = [
	{
		cadence: "daily",
		description: "Collect 2,400 MvM credits on Rottenburg for XP.",
		goal: 2400,
		id: "daily-rottenburg-credits",
		mapId: "mvm_rottenburg",
		mode: "expedition",
		progress: 1380,
		reward: { badge: "", bonusXp: 0, cosmetic: "", title: "" },
		statKey: "creditsCollected",
		title: "Sweep the streets",
	},
	{
		cadence: "daily",
		description: "Collect 1,800 MvM credits on Coaltown for XP.",
		goal: 1800,
		id: "daily-coaltown-credits",
		mapId: "mvm_coaltown",
		mode: "expedition",
		progress: 820,
		reward: { badge: "", bonusXp: 0, cosmetic: "", title: "" },
		statKey: "creditsCollected",
		title: "Coal Town courier",
	},
	{
		cadence: "daily",
		description: "Defeat 3 giant threats on Bigrock.",
		goal: 3,
		id: "daily-bigrock-giants",
		mapId: "mvm_bigrock",
		mode: "expedition",
		progress: 1,
		reward: { badge: "", bonusXp: 0, cosmetic: "", title: "" },
		statKey: "giantsKilled",
		title: "Bigrock giants",
	},
	{
		cadence: "daily",
		description: "Earn 25 assists on Decoy.",
		goal: 25,
		id: "daily-decoy-assists",
		mapId: "mvm_decoy",
		mode: "expedition",
		progress: 9,
		reward: { badge: "", bonusXp: 0, cosmetic: "", title: "" },
		statKey: "assists",
		title: "Decoy teamwork",
	},
	{
		cadence: "daily",
		description: "Pick up 2,400 MvM credits on Mannhattan.",
		goal: 2400,
		id: "daily-mannhattan-credits",
		mapId: "mvm_mannhattan",
		mode: "expedition",
		progress: 1100,
		reward: { badge: "", bonusXp: 0, cosmetic: "", title: "" },
		statKey: "creditsCollected",
		title: "Metro money",
	},
	{
		cadence: "daily",
		description: "Deal 75,000 damage on Ghost Town.",
		goal: 75_000,
		id: "daily-ghost-town-damage",
		mapId: "mvm_ghost_town",
		mode: "expedition",
		progress: 28_400,
		reward: { badge: "", bonusXp: 0, cosmetic: "", title: "" },
		statKey: "damage",
		title: "Ghost Town pressure",
	},
	{
		cadence: "daily",
		description: "Revive 3 mercs at the shared grave marker.",
		goal: 3,
		id: "daily-steeltrap-revive",
		mapId: "mvm_steeltrap",
		mode: "expedition",
		progress: 1,
		reward: { badge: "", bonusXp: 0, cosmetic: "", title: "" },
		statKey: "revives",
		title: "Steel Trap lifeline",
	},
	{
		cadence: "daily",
		description: "Pick up 2,400 MvM credits on Mannworks.",
		goal: 2400,
		id: "daily-mannworks-credits",
		mapId: "mvm_mannworks",
		mode: "expedition",
		progress: 720,
		reward: { badge: "", bonusXp: 0, cosmetic: "", title: "" },
		statKey: "creditsCollected",
		title: "Mannworks payroll",
	},
	{
		cadence: "daily",
		description: "Capture Badlands during the breach.",
		goal: 6,
		id: "daily-badlands-captures",
		mapId: "cp_badlands",
		mode: "rift",
		progress: 4,
		reward: { badge: "", bonusXp: 0, cosmetic: "", title: "" },
		statKey: "captures",
		title: "Keep the point",
	},
	{
		cadence: "weekly",
		description: "Survive all 8 waves and finish the boss route.",
		goal: 8,
		id: "weekly-mannworks-mission",
		mapId: "mvm_mannworks",
		mode: "rift",
		progress: 4,
		reward: {
			badge: "Mission runner",
			bonusXp: 0,
			cosmetic: "foundry-banner",
			title: "",
		},
		statKey: "wavesCleared",
		title: "Machine Massacre",
	},
	{
		cadence: "weekly",
		description: "Beat the stock Bigrock route before the boss convoy.",
		goal: 8,
		id: "weekly-bigrock-mission",
		mapId: "mvm_bigrock",
		mode: "rift",
		progress: 0,
		reward: { badge: "", bonusXp: 0, cosmetic: "bigrock-banner", title: "" },
		statKey: "wavesCleared",
		title: "Bone Shaker",
	},
	{
		cadence: "loop",
		description: "Keep the extra-health melee escorts alive.",
		goal: 120,
		id: "expedition-protect-engineers",
		mapId: "any",
		mode: "expedition",
		progress: 72,
		reward: { badge: "", bonusXp: 0, cosmetic: "escort-flare", title: "" },
		statKey: "wavesCleared",
		title: "Protect the Engineers",
	},
	...AOT_ROUTE_CONTRACTS,
	...MVM_MISSION_CONTRACTS,
	...MVM_MAP_CONTRACTS,
] as const satisfies readonly ContractDefinition[];

const SEASON_REWARD = (badge: string, title = ""): ContractReward => ({
	badge,
	bonusXp: 0,
	cosmetic: "season-0-cosmetic",
	title,
});
export const SEASON_CONTRACTS: readonly SeasonContractDefinition[] = (
	[
		[
			"season-kill-feed",
			"Keep the feed moving",
			"robotsKilled",
			250,
			"Killfeed regular",
		],
		[
			"season-big-targets",
			"Big target energy",
			"giantsKilled",
			18,
			"Giant slayer",
		],
		["season-tank-buster", "Tank division", "tanksDestroyed", 6, "Tank buster"],
		[
			"season-sentry-cleanup",
			"No more nests",
			"buildingsDestroyed",
			20,
			"Nest breaker",
		],
		[
			"season-buster-duty",
			"Buster duty",
			"sentryBustersDestroyed",
			12,
			"Buster control",
		],
		[
			"season-hatch-guardian",
			"Hatch guardian",
			"bombResets",
			15,
			"Hatch guardian",
		],
		["season-field-medic", "Field medic", "healing", 100_000, "Field medic"],
		["season-heavy-hitter", "Heavy hitter", "damage", 500_000, "Heavy hitter"],
		[
			"season-boss-breaker",
			"Break the boss",
			"bossDamage",
			80_000,
			"Boss breaker",
		],
		[
			"season-precision",
			"Clean sightlines",
			"headshots",
			75,
			"Clean sightlines",
		],
		[
			"season-backstab-bulletin",
			"Backstab bulletin",
			"backstabs",
			30,
			"Backstab bulletin",
		],
		["season-revival-line", "Hold the line", "revives", 24, "Hold the line"],
		[
			"season-credit-runner",
			"Credit runner",
			"creditsCollected",
			5000,
			"Credit runner",
		],
		["season-assist-count", "Team player", "assists", 200, "Team player"],
		["season-rough-day", "Take the hit", "damageTaken", 100_000, "Rough day"],
		[
			"season-engineer-shift",
			"Engineer shift",
			"buildingsBuilt",
			60,
			"Engineer shift",
		],
		["season-wave-sweep", "Wave sweep", "wavesCleared", 40, "Wave sweep"],
		[
			"season-final-score",
			"Finish the season",
			"missionsCompleted",
			10,
			"Season finisher",
		],
	] as const
).map(([id, title, statKey, goal, badge], index) => ({
	badge,
	cadence: "season" as const,
	description: `Complete the ${title.toLowerCase()} objective during Season 0.`,
	goal,
	id,
	mapId: "any",
	mode: index % 4 === 0 ? ("expedition" as const) : ("rift" as const),
	progress: Math.floor(goal * 0.42),
	reward: SEASON_REWARD(badge),
	season: "season-0",
	statKey,
	title,
})) as readonly SeasonContractDefinition[];

export const MASTERY_CONTRACTS: readonly MasteryContractDefinition[] = (
	[
		["Scout", "Scattergun", "damage", 50_000],
		["Soldier", "Rocket Launcher", "kills", 120],
		["Pyro", "Flamethrower", "damage", 75_000],
		["Demoman", "Stickybomb Launcher", "kills", 100],
		["Heavy", "Minigun", "damage", 100_000],
		["Engineer", "Rescue Ranger", "buildingsBuilt", 30],
		["Medic", "Medi Gun", "healing", 75_000],
		["Sniper", "Sniper Rifle", "headshots", 40],
		["Spy", "Knife", "backstabs", 20],
		["Scout", "Force-A-Nature", "kills", 80],
		["Soldier", "Buff Banner", "assists", 60],
		["Pyro", "Powerjack", "kills", 45],
	] as const
).map(([className, weaponName, statKey, goal], index) => ({
	badge: `${className} specialist`,
	bonusXp: 1500 + (index > 8 ? 700 : 0),
	cadence: "season" as const,
	className,
	description: `Earn ${goal.toLocaleString()} ${statKey} with the ${weaponName}.`,
	goal,
	id: `mastery-${className.toLowerCase()}-${weaponName.toLowerCase().replaceAll(" ", "-")}`,
	mapId: "any",
	masteryLevel: index > 8 ? 2 : 1,
	mode: index % 2 === 0 ? ("rift" as const) : ("expedition" as const),
	progress: Math.floor(goal * 0.58),
	reward: SEASON_REWARD(`${className} specialist`),
	season: "season-0",
	statKey,
	title: `${weaponName} mastery`,
	weaponName,
})) as readonly MasteryContractDefinition[];

/**
 * The offers that are on sale. An offer goes on this list only when its Polar
 * product exists and the game hands over what was paid for. None does yet, so
 * the store sells nothing: a shelf of things nobody can receive is not shown.
 */
export const SHOP_ITEMS_ON_SALE: ReadonlySet<string> = new Set();

/** Every offer Renown plans to sell. See `SHOP_ITEMS_ON_SALE` for what is sold. */
export const SHOP_ITEMS: readonly ShopItem[] = [
	{
		badge: "BEST VALUE",
		description:
			"Six extra season contract slots, a monthly title, and a cosmetic premium track. No combat power.",
		id: "renown-pass",
		kind: "subscription",
		name: "Renown Pass",
		price: "$9 / month",
		slug: "renown-pass",
	},
	{
		badge: "SEASON 0",
		description:
			"Cosmetic track for Season 0: titles, badges, banners, trails, auras, and sheens. No tokens or combat upgrades.",
		id: "season-pass-0",
		kind: "season-pass",
		name: "Season 0 pass",
		price: "$9.99 / season",
		slug: "season-pass-0",
	},
	{
		badge: "200 BARS",
		bars: 200,
		description: "A small stack of premium shop currency.",
		id: "australium-starter",
		kind: "australium",
		name: "Starter bars",
		price: "$1.99",
		slug: "australium-starter",
	},
	{
		badge: "600 BARS",
		bars: 600,
		description: "More Australium Bars for less per bar.",
		id: "australium-crate",
		kind: "australium",
		name: "Crate of bars",
		price: "$4.99",
		slug: "australium-crate",
	},
	{
		badge: "1,500 BARS",
		bars: 1500,
		description: "The best premium rate for the shop rotation.",
		id: "australium-vault",
		kind: "australium",
		name: "Vault reserve",
		price: "$9.99",
		slug: "australium-vault",
	},
	{
		badge: "COSMETIC",
		description:
			"A cosmetic red-orange exhaust trail for your merc silhouette.",
		id: "trail-afterburner",
		kind: "cosmetic",
		name: "Afterburner trail",
		price: "$3.99",
		slug: "trail-afterburner",
	},
	{
		badge: "COSMETIC",
		description: "A cosmetic Foundry season profile banner.",
		id: "banner-copperline",
		kind: "cosmetic",
		name: "Copperline banner",
		price: "$2.99",
		slug: "banner-copperline",
	},
	{
		badge: "COSMETIC",
		description: "A cosmetic ring for profile and in-game presentation.",
		id: "aura-signal",
		kind: "cosmetic",
		name: "Signal aura",
		price: "$4.99",
		slug: "aura-signal",
	},
	{
		badge: "COSMETIC",
		description: "A cosmetic weapon sheen. It never changes damage.",
		id: "sheen-mercenary",
		kind: "cosmetic",
		name: "Mercenary sheen",
		price: "$3.99",
		slug: "sheen-mercenary",
	},
];

export const DEFAULT_SEASON: SeasonConfig = {
	endDate: null,
	id: "season-0",
	label: "Season 0 · The Foundry",
	number: 0,
	passLevels: 100,
	startDate: "2026-08-01",
};

const PASS_REWARD_CATALOG: readonly {
	free: string;
	kind: PassRewardKind;
	premium: string;
}[] = [
	{ free: "Ready Up", kind: "title", premium: "Mission Control" },
	{ free: "Hello, Merc", kind: "emote", premium: "Thanks, Team" },
	{ free: "Foundry Route", kind: "banner", premium: "Invasion Route" },
	{ free: "Copper Trail", kind: "trail", premium: "Australium Trail" },
	{ free: "Signal Aura", kind: "aura", premium: "Portal Aura" },
	{ free: "Steel Sheen", kind: "sheen", premium: "Team Shine" },
];

export const SEASON_PASS_REWARDS: readonly SeasonPassReward[] = Array.from(
	{ length: DEFAULT_SEASON.passLevels },
	(_, index) => {
		const level = index + 1;
		const catalog =
			PASS_REWARD_CATALOG[index % PASS_REWARD_CATALOG.length] ??
			PASS_REWARD_CATALOG[0];
		if (!catalog) {
			throw new Error("Season pass reward catalog cannot be empty");
		}
		const milestone = level % 10 === 0;
		return {
			free: {
				id: `season-0-free-${level}`,
				kind: milestone ? "badge" : catalog.kind,
				label: milestone
					? `Season 0 Casual badge · ${level}`
					: `${catalog.free} · ${String(level).padStart(2, "0")}`,
			},
			level,
			premium: {
				id: `season-0-premium-${level}`,
				kind: milestone ? "badge" : catalog.kind,
				label: milestone
					? `Season 0 elite badge · ${level}`
					: `${catalog.premium} · ${String(level).padStart(2, "0")}`,
			},
		};
	}
);

export const DEFAULT_OPERATION_CONFIG: OperationConfig = {
	dailyExpeditionCount: 2,
	dailyResetHourUtc: 0,
	maxPlayers: 10,
	minPlayers: 1,
	rotationPool: "mixed",
	weeklyMissionCount: 5,
	weeklyResetDayUtc: 2,
};

const RENOWN_MENU_CHARACTER_URL =
	"https://wiki.teamfortress.com/w/images/9/98/Main_menu_mvm_heavy_bot.png";

const RENOWN_SEASONAL_CHARACTER_URLS: Record<SeasonalThemeId, string> = {
	foundry: RENOWN_MENU_CHARACTER_URL,
	halloween:
		"https://wiki.teamfortress.com/w/images/5/57/Main_menu_zombie_heavy.png",
	summer: "https://wiki.teamfortress.com/w/images/d/d3/Main_menu_scout.png",
	winter:
		"https://wiki.teamfortress.com/w/images/f/ff/Main_menu_xms2023_krampus.png",
};

const SEASONAL_THEMES: Readonly<
	Record<SeasonalThemeId, SeasonalThemeDefinition>
> = {
	foundry: {
		announcement:
			"Season 0 is live: stock MvM maps lead the rotation and every credit is XP.",
		backgroundImageUrl:
			"https://wiki.teamfortress.com/w/images/f/f1/Background_mvm_widescreen.png",
		characterImageUrl: RENOWN_SEASONAL_CHARACTER_URLS.foundry,
		holiday: null,
		id: "foundry",
		label: "Foundry cycle",
	},
	halloween: {
		announcement:
			"Scream Fortress rules are active: spell drops, skeletons, and seasonal contracts are live.",
		backgroundImageUrl:
			"https://wiki.teamfortress.com/w/images/0/0d/Background_halloween_2015_widescreen.jpg",
		characterImageUrl: RENOWN_SEASONAL_CHARACTER_URLS.halloween,
		holiday: "Halloween",
		id: "halloween",
		label: "Scream Fortress",
	},
	summer: {
		announcement:
			"The summer operation is warming up: bonus events and bright-weather maps are in rotation.",
		backgroundImageUrl:
			"https://wiki.teamfortress.com/w/images/9/99/Background_summer2023_widescreen.png",
		characterImageUrl: RENOWN_SEASONAL_CHARACTER_URLS.summer,
		holiday: "Summer",
		id: "summer",
		label: "Summer operation",
	},
	winter: {
		announcement:
			"Smissmas supply is in: seasonal cosmetics and winter contracts are on rotation.",
		backgroundImageUrl:
			"https://wiki.teamfortress.com/w/images/e/ef/Background_xmas2023_widescreen.png",
		characterImageUrl: RENOWN_SEASONAL_CHARACTER_URLS.winter,
		holiday: "Winter",
		id: "winter",
		label: "Smissmas operation",
	},
};

export function getSeasonalTheme(date: Date): SeasonalThemeDefinition {
	const month = date.getUTCMonth();
	const day = date.getUTCDate();
	if (month === 9 || (month === 10 && day <= 7)) {
		return SEASONAL_THEMES.halloween;
	}
	if (month === 11 || (month === 0 && day <= 7)) {
		return SEASONAL_THEMES.winter;
	}
	if (month === 6 || (month === 7 && day <= 14)) {
		return SEASONAL_THEMES.summer;
	}
	return SEASONAL_THEMES.foundry;
}

// The official Casual Mode table uses a different amount of XP per level in
// each 25-level grade band. Renown reuses those thresholds for career rank
// and the first 100 levels of the season track; it does not use a linear XP
// placeholder.
const CASUAL_LEVEL_XP_STEP_BY_LEVEL = [
	{ firstLevel: 2, lastLevel: 26, step: 750 },
	{ firstLevel: 27, lastLevel: 51, step: 1250 },
	{ firstLevel: 52, lastLevel: 76, step: 2000 },
	{ firstLevel: 77, lastLevel: 101, step: 3000 },
	{ firstLevel: 102, lastLevel: 126, step: 4500 },
	{ firstLevel: 127, lastLevel: 150, step: 7000 },
] as const;

const CASUAL_GRADE_BY_LEVEL: readonly {
	firstLevel: number;
	grade: CasualGrade;
	lastLevel: number;
}[] = [
	{ firstLevel: 1, grade: "Civilian", lastLevel: 25 },
	{ firstLevel: 26, grade: "Freelance", lastLevel: 50 },
	{ firstLevel: 51, grade: "Mercenary", lastLevel: 75 },
	{ firstLevel: 76, grade: "Commando", lastLevel: 100 },
	{ firstLevel: 101, grade: "Assassin", lastLevel: 125 },
	{ firstLevel: 126, grade: "Elite", lastLevel: 150 },
];

export const CASUAL_LEVEL_COUNT = 150;

export function casualXpRequiredForLevel(level: number): number {
	const safeLevel = Math.min(
		CASUAL_LEVEL_COUNT,
		Math.max(1, Math.floor(level))
	);
	let total = 0;
	for (let currentLevel = 2; currentLevel <= safeLevel; currentLevel++) {
		const band = CASUAL_LEVEL_XP_STEP_BY_LEVEL.find(
			(entry) =>
				currentLevel >= entry.firstLevel && currentLevel <= entry.lastLevel
		);
		if (!band) {
			throw new Error(`Casual XP band is missing for level ${currentLevel}`);
		}
		total += band.step;
	}
	return total;
}

export const CASUAL_LEVEL_XP: readonly number[] = Array.from(
	{ length: CASUAL_LEVEL_COUNT },
	(_, index) => casualXpRequiredForLevel(index + 1)
);

const CASUAL_XP_PER_TIER = casualXpRequiredForLevel(CASUAL_LEVEL_COUNT);

export interface CasualProgression {
	grade: CasualGrade;
	level: number;
	rank: number;
	tier: number;
	xp: number;
	xpForLevel: number;
	xpIntoLevel: number;
	xpToNext: number;
}

export function getCasualProgression(totalXp: number): CasualProgression {
	const xp = Number.isFinite(totalXp) ? Math.max(0, Math.floor(totalXp)) : 0;
	const tier = Math.min(
		8,
		Math.floor(Math.max(0, xp - 1) / CASUAL_XP_PER_TIER) + 1
	);
	const tierBaseXp = (tier - 1) * CASUAL_XP_PER_TIER;
	const tierXp = Math.min(CASUAL_XP_PER_TIER, Math.max(0, xp - tierBaseXp));
	let level = 1;
	for (
		let currentLevel = 1;
		currentLevel <= CASUAL_LEVEL_COUNT;
		currentLevel++
	) {
		if (casualXpRequiredForLevel(currentLevel) <= tierXp) {
			level = currentLevel;
		}
	}
	const grade =
		CASUAL_GRADE_BY_LEVEL.find(
			(entry) => level >= entry.firstLevel && level <= entry.lastLevel
		)?.grade ?? "Civilian";
	const xpForLevel = casualXpRequiredForLevel(level);
	const nextLevel = Math.min(CASUAL_LEVEL_COUNT, level + 1);
	const xpToNext = casualXpRequiredForLevel(nextLevel);
	return {
		grade,
		level,
		rank: (tier - 1) * CASUAL_LEVEL_COUNT + level,
		tier,
		xp,
		xpForLevel,
		xpIntoLevel: tierXp - xpForLevel,
		xpToNext,
	};
}

export const DEFAULT_LEADERBOARDS: LeaderboardSnapshot = {
	career: [],
	mission: [],
	season: [],
	wave: [],
};

export const DEFAULT_FEATURED_EVENT: FeaturedBonusEvent = {
	description: "No bonus operation is active right now.",
	endsAt: "2099-12-31T00:00:00.000Z",
	id: "no-active-event",
	label: "No active event",
	mapId: "mvm_mannworks",
	mode: "rift",
	multiplier: 1,
};

export const DEFAULT_ADMIN_CONFIG: RenownAdminConfig = {
	contracts: CONTRACTS,
	duckPassRewards: DUCK_PASS_REWARDS,
	enabledAotRouteIds: AOT_ROUTES.map((route) => route.id),
	enabledMapIds: MAPS.map((map) => map.id),
	enabledMissionIds: [
		...MVM_MISSIONS.map((mission) => mission.popfile),
		...AOT_ROUTES.map((route) => route.popfile),
	],
	featuredEvent: null,
	mapContracts: Object.fromEntries(
		MAPS.map((map) => [
			map.id,
			CONTRACTS.filter((contract) => contract.mapId === map.id).map(
				(contract) => contract.id
			),
		])
	),
	masteryContracts: MASTERY_CONTRACTS,
	operation: DEFAULT_OPERATION_CONFIG,
	season: DEFAULT_SEASON,
	seasonContracts: SEASON_CONTRACTS,
	seasonPassRewards: SEASON_PASS_REWARDS,
};
export const DEFAULT_PROFILE: ProfileSnapshot = {
	badges: [],
	currentActivity: null,
	displayName: "Unlinked merc",
	equippedSpell: null,
	online: false,
	ownedSpellItems: [],
	spellShards: 0,
	spellTokens: [],
	statDisplays: [
		{
			key: "robotsKilled",
			label: "Robots destroyed",
			requirement: "Career default",
			unlocked: true,
		},
		{
			key: "bestWave",
			label: "Best Expedition wave",
			requirement: "Reach wave 10",
			unlocked: true,
		},
		{
			key: "timePlayedSeconds",
			label: "Time in the field",
			requirement: "Career default",
			unlocked: true,
		},
		{
			key: "revives",
			label: "Mercs revived",
			requirement: "Career default",
			unlocked: true,
		},
		{
			key: "bossDamage",
			label: "Boss damage",
			requirement: "Complete 1 Mission",
			unlocked: true,
		},
		{
			key: "giantsKilled",
			label: "Giants defeated",
			requirement: "Career default",
			unlocked: true,
		},
		{
			key: "creditsCollected",
			label: "Credits secured",
			requirement: "Career default",
			unlocked: true,
		},
		{
			key: "missionsCompleted",
			label: "Missions cleared",
			requirement: "Clear 25 Missions",
			unlocked: false,
		},
		{
			key: "captures",
			label: "Captures",
			requirement: "Complete the AOT contract",
			unlocked: false,
		},
	],
	title: "Recruit",
	tokens: {},
};
export const DEFAULT_ACTIVITY: readonly ActivityServer[] = [];
export const DEFAULT_RUNS: readonly RunSession[] = [];

export const DAILY_MAP_IDS = [
	"mvm_rottenburg",
	"mvm_coaltown",
	"mvm_bigrock",
	"mvm_decoy",
	"mvm_mannhattan",
	"mvm_ghost_town",
	"mvm_mannworks",
] as const;
export const WEEKLY_MISSION_IDS = [
	"weekly-mannworks-mission",
	"weekly-bigrock-mission",
] as const;
const DAY_MS = 86_400_000;
const TUESDAY_DAY_INDEX = 5;

function dayIndex(date: Date): number {
	return Math.floor(
		Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) /
			DAY_MS
	);
}
function dateKey(date: Date): string {
	return date.toISOString().slice(0, 10);
}
function weekKey(date: Date): string {
	return `week-${Math.floor((dayIndex(date) - TUESDAY_DAY_INDEX) / 7)}`;
}
function weeklyIndex(date: Date): number {
	return Math.floor((dayIndex(date) - TUESDAY_DAY_INDEX) / 7);
}
function cycleItem<T>(items: readonly T[], index: number): T {
	const item = items[index % items.length];
	if (item === undefined) {
		throw new Error("Rotation cycle cannot be empty");
	}
	return item;
}

function resolveAdminConfig(
	config?: Partial<RenownAdminConfig>
): RenownAdminConfig {
	const base = DEFAULT_ADMIN_CONFIG;
	return {
		...base,
		...config,
		contracts: withWorkshopContracts(
			config?.contracts ?? base.contracts,
			config?.enabledMapIds ?? base.enabledMapIds,
			config?.enabledMissionIds ?? base.enabledMissionIds
		),
		duckPassRewards: config?.duckPassRewards ?? base.duckPassRewards,
		enabledAotRouteIds: config?.enabledAotRouteIds ?? base.enabledAotRouteIds,
		enabledMapIds: config?.enabledMapIds ?? base.enabledMapIds,
		enabledMissionIds: config?.enabledMissionIds ?? base.enabledMissionIds,
		mapContracts: config?.mapContracts ?? base.mapContracts,
		masteryContracts: config?.masteryContracts ?? base.masteryContracts,
		operation: { ...base.operation, ...config?.operation },
		season: config?.season ?? base.season,
		seasonContracts: config?.seasonContracts ?? base.seasonContracts,
		seasonPassRewards: config?.seasonPassRewards ?? base.seasonPassRewards,
	};
}

function configuredAotRoutes(
	config: RenownAdminConfig
): readonly AotRouteDefinition[] {
	const mapIds = new Set(config.enabledMapIds);
	const missionIds = new Set(config.enabledMissionIds);
	const routeIds = new Set(config.enabledAotRouteIds);
	const routes = AOT_ROUTES.filter(
		(route) =>
			routeIds.has(route.id) &&
			mapIds.has(route.mapId) &&
			missionIds.has(route.popfile)
	);
	return routes.length > 0 ? routes : AOT_ROUTES;
}

type RotationCandidate =
	| { kind: "aot"; route: AotRouteDefinition }
	| { kind: "stock"; mission: MvmMissionDefinition };

function rotationCandidateMapId(candidate: RotationCandidate): string {
	return candidate.kind === "aot"
		? candidate.route.mapId
		: candidate.mission.mapId;
}

function pickDistinctCandidates(
	candidates: readonly RotationCandidate[],
	start: number,
	count: number,
	blockedMapIds: ReadonlySet<string> = new Set()
): readonly RotationCandidate[] {
	const selected: RotationCandidate[] = [];
	const seenMapIds = new Set(blockedMapIds);
	for (
		let offset = 0;
		offset < candidates.length && selected.length < count;
		offset++
	) {
		const candidate = cycleItem(candidates, start + offset);
		const mapId = rotationCandidateMapId(candidate);
		if (seenMapIds.has(mapId)) {
			continue;
		}
		seenMapIds.add(mapId);
		selected.push(candidate);
	}
	for (let offset = 0; selected.length < count; offset++) {
		selected.push(cycleItem(candidates, start + offset));
	}
	return selected;
}

function configuredRotationCandidates(
	config: RenownAdminConfig
): readonly RotationCandidate[] {
	const mapIds = new Set(config.enabledMapIds);
	const missionIds = new Set(config.enabledMissionIds);
	const stock = [
		...MVM_MISSIONS.filter(
			(mission) => mapIds.has(mission.mapId) && missionIds.has(mission.popfile)
		),
		...enabledWorkshopMissions(config.enabledMapIds, config.enabledMissionIds),
	].map((mission) => ({ kind: "stock" as const, mission }));
	const aot = configuredAotRoutes(config).map((route) => ({
		kind: "aot" as const,
		route,
	}));
	const candidates =
		config.operation.rotationPool === "stock"
			? stock
			: config.operation.rotationPool === "aot"
				? aot
				: [...stock, ...aot];
	if (candidates.length > 0) {
		return candidates;
	}
	return AOT_ROUTES.map((route) => ({ kind: "aot" as const, route }));
}

export function normalizeAdminContract(
	entry: AdminContractDefinition
): ContractDefinition {
	if (!entry.id) {
		throw new Error("Configured contracts require an id");
	}
	const mapId = entry.mapId ?? entry.map ?? "any";
	const reward = entry.reward ??
		entry.rewards ?? {
			badge: "",
			bonusXp: 0,
			cosmetic: "",
			title: "",
		};
	return {
		actorField:
			entry.actorField === "all" || entry.actorField === "player"
				? entry.actorField
				: undefined,
		actorType: entry.actorType,
		amountField: entry.amountField,
		cadence: entry.cadence ?? "season",
		description:
			entry.description ?? entry.displayName ?? entry.title ?? entry.id,
		event: entry.event,
		filters: entry.filters ?? {},
		goal: entry.goal ?? entry.target ?? 1,
		id: entry.id,
		mapId: mapId === "*" ? "any" : mapId,
		mission: entry.mission,
		mode: entry.mode === "any" || !entry.mode ? "rift" : entry.mode,
		...(entry.parent ? { parent: entry.parent } : {}),
		...(entry.points === undefined ? {} : { points: entry.points }),
		progress: Math.max(0, entry.progress ?? 0),
		reward,
		statKey: entry.statKey ?? "kills",
		title: entry.title ?? entry.displayName ?? entry.id,
	};
}

function normalizeSeasonContract(
	entry: AdminContractDefinition
): SeasonContractDefinition {
	return {
		...normalizeAdminContract(entry),
		badge: entry.badge ?? entry.reward?.badge ?? entry.rewards?.badge ?? "",
		season: entry.season ?? "season-0",
	};
}

function normalizeMasteryContract(
	entry: AdminContractDefinition
): MasteryContractDefinition {
	const contract = normalizeAdminContract(entry);
	return {
		...contract,
		bonusXp: entry.bonusXp ?? contract.reward.bonusXp,
		className: entry.className ?? "Mercenary",
		masteryLevel: entry.masteryLevel ?? 1,
		weaponName: entry.weaponName ?? "Loadout",
	};
}

function configuredContract(
	id: string,
	config: RenownAdminConfig
): ContractDefinition {
	const contract = config.contracts.find((entry) => entry.id === id);
	if (contract) {
		return normalizeAdminContract(contract);
	}
	const fallback = CONTRACTS.find((entry) => entry.id === id);
	if (fallback) {
		return fallback;
	}
	throw new Error(`Unknown configured contract: ${id}`);
}

function configuredStockContract(
	mission: MvmMissionDefinition,
	mode: "rift" | "expedition",
	config: RenownAdminConfig
): ContractDefinition {
	const contracts = config.contracts.map(normalizeAdminContract);
	const contract = contracts.find(
		(entry) =>
			!entry.parent &&
			entry.mapId === mission.mapId &&
			(entry.mode === mode || entry.mode === "rift") &&
			(entry.mission === mission.popfile ||
				entry.cadence === (mode === "expedition" ? "daily" : "weekly"))
	);
	if (contract) {
		return contract;
	}
	const fallback = MVM_MISSION_CONTRACTS.find(
		(entry) => entry.mission === mission.popfile
	);
	if (fallback) {
		return normalizeAdminContract(fallback);
	}
	return {
		cadence: mode === "expedition" ? "daily" : "weekly",
		description: `Complete ${mission.name} on ${mission.mapId}.`,
		goal: mission.waves,
		id: `${mode}-${mission.id}-clear`,
		mapId: mission.mapId,
		mission: mission.popfile,
		mode,
		progress: 0,
		reward: { badge: "", bonusXp: 0, cosmetic: "", title: "" },
		statKey: "wavesCleared",
		title: mission.name,
	};
}

export function findMapById(mapId: string): MapDefinition | undefined {
	const map = MAPS.find((entry) => entry.id === mapId);
	if (map) {
		return map;
	}
	const workshop = findWorkshopMap(mapId);
	return workshop
		? {
				id: workshop.id,
				label: workshop.label,
				modes: ["rift", "expedition"],
				origin: "Steam Workshop",
				source: "workshop",
				threat: workshopCredit(workshop.authors),
			}
		: undefined;
}

const RUN_MISSION_WAVES: ReadonlyMap<string, number> = new Map(
	[
		...MVM_MISSIONS,
		...WORKSHOP_MISSIONS,
		...AOT_ROUTES.map((route) => ({
			popfile: route.popfile,
			waves: route.waves,
		})),
	].map((mission): [string, number] => [
		mission.popfile.toLowerCase().replaceAll(/[^a-z0-9_-]/g, "-"),
		mission.waves,
	])
);

/**
 * How many waves the mission behind a run has, or undefined for a mission
 * outside the catalogs. A game server reports the population file name with
 * every character outside a-z, 0-9, "_" and "-" turned into "-".
 */
export function findMissionWaves(runMissionId: string): number | undefined {
	return RUN_MISSION_WAVES.get(runMissionId.toLowerCase());
}

export function getDailyMapCycle(): readonly MapDefinition[] {
	return DAILY_MAP_IDS.map((mapId) => {
		const map = findMapById(mapId);
		if (!map) {
			throw new Error(`Daily map is not registered: ${mapId}`);
		}
		return map;
	});
}

function findContractById(id: string): ContractDefinition {
	const contract = CONTRACTS.find((entry) => entry.id === id);
	if (!contract) {
		throw new Error(`Unknown contract: ${id}`);
	}
	return contract;
}

export function getWeeklyMissionCycle(): readonly ContractDefinition[] {
	return WEEKLY_MISSION_IDS.map(findContractById);
}

export function getDailyRotation(date: Date): DailyRotation {
	const mapId = cycleItem(DAILY_MAP_IDS, dayIndex(date));
	const map = findMapById(mapId);
	const contract = CONTRACTS.find(
		(entry) => entry.cadence === "daily" && entry.mapId === mapId
	);
	if (!(map && contract)) {
		throw new Error(`Daily rotation is not registered for map: ${mapId}`);
	}
	return {
		contract,
		dateKey: dateKey(date),
		label: new Intl.DateTimeFormat("en-US", {
			day: "numeric",
			month: "short",
			timeZone: "UTC",
		}).format(date),
		map,
		mode: contract.mode,
	};
}

export function getWeeklyRotation(date: Date): WeeklyRotation {
	const mission = findContractById(
		cycleItem(WEEKLY_MISSION_IDS, weeklyIndex(date))
	);
	const map = findMapById(mission.mapId);
	if (!map) {
		throw new Error(`Weekly map is not registered: ${mission.mapId}`);
	}
	return {
		label: `Resets Tuesday · ${map.label}`,
		map,
		mission,
		mode: "rift",
		rift: mission,
		weekKey: weekKey(date),
	};
}

function createAotDailyRotation(
	route: AotRouteDefinition,
	date: Date,
	mode: "rift" | "expedition",
	config: RenownAdminConfig
): DailyRotation {
	const map = findMapById(route.mapId);
	const contract = configuredContract(`daily-aot-${route.id}-${mode}`, config);
	if (!map) {
		throw new Error(`AOT route map is not registered: ${route.mapId}`);
	}
	return {
		aotRoute: route,
		contract,
		dateKey: dateKey(date),
		label: `${route.label} · ${map.label}`,
		map,
		mode,
	};
}

function createStockDailyRotation(
	mission: MvmMissionDefinition,
	date: Date,
	mode: "rift" | "expedition",
	config: RenownAdminConfig
): DailyRotation {
	const map = findMapById(mission.mapId);
	if (!map) {
		throw new Error(`Stock route map is not registered: ${mission.mapId}`);
	}
	return {
		contract: configuredStockContract(mission, mode, config),
		dateKey: dateKey(date),
		label: `${mission.name} · ${map.label}`,
		map,
		mode,
	};
}

function createAotWeeklyRotation(
	route: AotRouteDefinition,
	date: Date,
	index: number,
	config: RenownAdminConfig,
	routeCount: number
): WeeklyRotation {
	const map = findMapById(route.mapId);
	const mission = configuredContract(`weekly-aot-${route.id}-rift`, config);
	if (!map) {
		throw new Error(`AOT route map is not registered: ${route.mapId}`);
	}
	return {
		aotRoute: route,
		label: `Weekly route ${index + 1} / ${routeCount} · ${map.label}`,
		map,
		mission,
		mode: "rift",
		rift: mission,
		weekKey: weekKey(date),
	};
}

function createStockWeeklyRotation(
	mission: MvmMissionDefinition,
	date: Date,
	index: number,
	config: RenownAdminConfig,
	routeCount: number
): WeeklyRotation {
	const map = findMapById(mission.mapId);
	if (!map) {
		throw new Error(`Stock route map is not registered: ${mission.mapId}`);
	}
	const contract = configuredStockContract(mission, "rift", config);
	return {
		label: `Weekly operation ${index + 1} / ${routeCount} · ${map.label}`,
		map,
		mission: contract,
		mode: "rift",
		rift: contract,
		weekKey: weekKey(date),
	};
}

function createDailyRotationFromCandidate(
	candidate: RotationCandidate,
	date: Date,
	mode: "rift" | "expedition",
	config: RenownAdminConfig
): DailyRotation {
	return candidate.kind === "aot"
		? createAotDailyRotation(candidate.route, date, mode, config)
		: createStockDailyRotation(candidate.mission, date, mode, config);
}

function createWeeklyRotationFromCandidate(
	candidate: RotationCandidate,
	date: Date,
	index: number,
	config: RenownAdminConfig,
	routeCount: number
): WeeklyRotation {
	return candidate.kind === "aot"
		? createAotWeeklyRotation(candidate.route, date, index, config, routeCount)
		: createStockWeeklyRotation(
				candidate.mission,
				date,
				index,
				config,
				routeCount
			);
}

export function getDailyExpeditionRotations(
	date: Date,
	config?: Partial<RenownAdminConfig>
): readonly DailyRotation[] {
	const resolved = resolveAdminConfig(config);
	const candidates = configuredRotationCandidates(resolved);
	const count = Math.min(
		2,
		Math.max(1, Math.trunc(resolved.operation.dailyExpeditionCount))
	);
	const start = dayIndex(date);
	const selected = pickDistinctCandidates(candidates, start, count);
	return selected.map((candidate) =>
		createDailyRotationFromCandidate(candidate, date, "expedition", resolved)
	);
}

export function getDailyMissionRotation(
	date: Date,
	config?: Partial<RenownAdminConfig>
): DailyRotation {
	const resolved = resolveAdminConfig(config);
	const candidates = configuredRotationCandidates(resolved);
	const expeditions = getDailyExpeditionRotations(date, resolved);
	const blockedMapIds = new Set(expeditions.map((rotation) => rotation.map.id));
	const candidate = pickDistinctCandidates(
		candidates,
		dayIndex(date) + 2,
		1,
		blockedMapIds
	)[0];
	if (!candidate) {
		throw new Error("Daily Mission rotation cannot be empty");
	}
	return createDailyRotationFromCandidate(candidate, date, "rift", resolved);
}

export function getWeeklyMissionRotations(
	date: Date,
	config?: Partial<RenownAdminConfig>
): readonly WeeklyRotation[] {
	const resolved = resolveAdminConfig(config);
	const candidates = configuredRotationCandidates(resolved);
	const count = Math.min(
		5,
		Math.max(1, Math.trunc(resolved.operation.weeklyMissionCount))
	);
	const start = weeklyIndex(date);
	const selected = pickDistinctCandidates(candidates, start, count);
	return selected.map((candidate, offset) =>
		createWeeklyRotationFromCandidate(candidate, date, offset, resolved, count)
	);
}

export function getPortalSnapshot(
	date: Date,
	config?: Partial<RenownAdminConfig>
): PortalSnapshot {
	const resolved = resolveAdminConfig(config);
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
	return {
		activity: DEFAULT_ACTIVITY,
		aotRoutes: activeAotRoutes,
		botTiers: BOT_TIERS,
		dailyExpeditions,
		dailyMission,
		defaultStats: DEFAULT_STATS,
		duckPassRewards: resolved.duckPassRewards,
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
		season: resolved.season,
		seasonalTheme: getSeasonalTheme(date),
		seasonContracts: resolved.seasonContracts.map(normalizeSeasonContract),
		seasonPassRewards: resolved.seasonPassRewards,
		shopItems: SHOP_ITEMS.filter((item) => SHOP_ITEMS_ON_SALE.has(item.slug)),
		spellShop: SPELL_SHOP_ITEMS,
		spells: SPELLS,
		webSpellPurchases: false,
		today: dailyExpeditions[0] ?? getDailyRotation(date),
		tokenCatalog: TOKEN_CATALOG,
		tokenRecipes: TOKEN_RECIPES,
		tokenTiers: TOKEN_TIERS,
		week: weeklyMissions[0] ?? getWeeklyRotation(date),
		weeklyMissions,
	};
}

export function tokenTierById(tier: TokenTier): TokenTierDefinition {
	const found = TOKEN_TIERS.find((entry) => entry.id === tier);
	if (!found) {
		throw new Error(`Unknown token tier: ${tier}`);
	}
	return found;
}
export function botTierById(tier: BotTier): BotTierDefinition {
	const found = BOT_TIERS.find((entry) => entry.id === tier);
	if (!found) {
		throw new Error(`Unknown bot tier: ${tier}`);
	}
	return found;
}
export function tokenCraftInputCount(sourceTier: TokenTier): number {
	return tokenTierById(
		sourceTier === "freelance"
			? "mercenary"
			: sourceTier === "mercenary"
				? "commando"
				: "elite"
	).inputCount;
}

const STAR_TIME_THRESHOLDS: Readonly<
	Record<string, readonly [number, number, number, number, number]>
> = {
	cp_badlands: [1800, 1500, 1260, 1080, 900],
	koth_viaduct: [1500, 1260, 1080, 900, 780],
	mvm_goldshade: [2100, 1800, 1500, 1200, 1020],
	mvm_mannworks: [1800, 1500, 1260, 1080, 900],
	pl_upward: [1800, 1500, 1260, 1080, 900],
};

/**
 * The clear time each star needs on a mission, in seconds, from one star to
 * five: the same thresholds `calculateRunStars` uses, scaled to its waves.
 */
export function starParSeconds(
	mapId: string,
	waves: number
): readonly number[] {
	const thresholds = STAR_TIME_THRESHOLDS[mapId] ?? [
		2100, 1800, 1500, 1260, 1080,
	];
	const scale = Math.max(1, waves) / 8;
	return thresholds.map((seconds) => Math.round(seconds * scale));
}

export function calculateRunStars(
	mapId: string,
	mode: GameModeId,
	wave: number,
	durationSeconds: number,
	completed: boolean
): number {
	if (
		!completed ||
		wave <= 0 ||
		durationSeconds < 0 ||
		(mode === "rift" && wave < 8)
	) {
		return 0;
	}
	if (mode === "expedition") {
		return Math.min(
			5,
			Math.max(1, Math.floor(wave / 10) + (wave % 10 >= 5 ? 1 : 0))
		);
	}
	const thresholds = STAR_TIME_THRESHOLDS[mapId] ?? [
		2100, 1800, 1500, 1260, 1080,
	];
	const perWaveDuration = (durationSeconds * 8) / Math.max(1, wave);
	for (let index = thresholds.length - 1; index >= 0; index -= 1) {
		const threshold = thresholds[index];
		if (threshold !== undefined && perWaveDuration <= threshold) {
			return index + 1;
		}
	}
	return 1;
}

export function calculateWaveStars(
	mode: GameModeId,
	wave: number,
	durationSeconds: number,
	completed: boolean
): number {
	if (!completed || wave <= 0 || durationSeconds < 0) {
		return 0;
	}
	if (mode === "expedition") {
		return Math.min(
			5,
			Math.max(1, Math.floor(wave / 10) + (wave % 10 >= 5 ? 1 : 0))
		);
	}
	if (durationSeconds <= 120) {
		return 5;
	}
	if (durationSeconds <= 150) {
		return 4;
	}
	if (durationSeconds <= 180) {
		return 3;
	}
	if (durationSeconds <= 225) {
		return 2;
	}
	return 1;
}

export function ducksFromStars(stars: number): number {
	return Math.max(0, Math.min(5, Math.floor(stars)));
}

export const DEFAULT_STATS: PlayerStats = {
	assists: 0,
	backstabs: 0,
	bestHaul: 0,
	bestWave: 0,
	bombResets: 0,
	bossDamage: 0,
	buildingsBuilt: 0,
	buildingsDestroyed: 0,
	captures: 0,
	creditsCollected: 0,
	damage: 0,
	damageTaken: 0,
	deaths: 0,
	ducksEarned: 0,
	extractions: 0,
	giantsKilled: 0,
	haulBanked: 0,
	headshots: 0,
	healing: 0,
	kills: 0,
	missionsCompleted: 0,
	revives: 0,
	robotsKilled: 0,
	sentryBustersDestroyed: 0,
	tanksDestroyed: 0,
	timePlayedSeconds: 0,
	wavesCleared: 0,
};
export const DEFAULT_PROGRESSION: ProgressionSnapshot = {
	bestWave: 0,
	careerGrade: "Civilian",
	careerLevel: 1,
	careerRank: 1,
	careerTier: 1,
	careerXp: 0,
	careerXpForLevel: 0,
	careerXpToNext: 750,
	duckPassLevel: 0,
	duckPassMaxLevel: 6,
	ducks: 0,
	missionsCompleted: 0,
	seasonGrade: "Civilian",
	seasonLevel: 1,
	seasonPassLevel: 1,
	seasonPassLevelCount: 100,
	seasonPassMaxLevel: 100,
	seasonTier: 1,
	seasonXp: 0,
	seasonXpForLevel: 0,
	seasonXpToNext: 750,
	spellShards: 0,
	teamSupportXp: 0,
	timePlayedSeconds: 0,
	weeklyBoostMultiplier: 2,
	weeklyBoostUnlocked: false,
	weeklyBoostXpBank: 100_000,
	weeklyBoostXpUsed: 0,
	weeklyDailyStreak: 0,
	weeklyDailyStreakGoal: 3,
};

// ---------------------------------------------------------------------------
// Playlists
//
// A playlist is what a player picks on the Play screen and what a game server
// runs. Each one has its own rotation window (weekly, daily or a short slot),
// a list of maps for the current window, optional modifiers, and the rules the
// SourceMod plugin applies. The web portal, the API and the plugin all read
// the schedule from these functions, so the three never disagree.
// ---------------------------------------------------------------------------

export type PlaylistId = "missions" | "expeditions" | "blitz" | "elite";
export type PlaylistCadence = "weekly" | "daily" | "slot";
export type ModifierId =
	| "glass_cannon"
	| "elite_surge"
	| "low_gravity"
	| "bloodlust"
	| "hardcore"
	| "double_xp";

export interface ModifierDefinition {
	description: string;
	id: ModifierId;
	label: string;
	short: string;
}

export interface PlaylistDefinition {
	accent: "red" | "blue" | "gold" | "green";
	cadence: PlaylistCadence;
	cadenceLabel: string;
	description: string;
	durationLabel: string;
	id: PlaylistId;
	label: string;
	maxPlayers: number;
	minPlayers: number;
	mode: "rift" | "expedition";
	rules: readonly string[];
	slotHours: number;
	tagline: string;
	/**
	 * What this playlist does that normal Mann vs. Machine does not, in a few
	 * short lines for players who know stock MvM. Only what the game does now.
	 */
	versusStock: readonly string[];
	xpMultiplier: number;
}

export interface PlaylistEntry {
	aotRouteId: string | null;
	contractId: string | null;
	difficulty: string | null;
	id: string;
	mapId: string;
	mapLabel: string;
	mode: "rift" | "expedition";
	popfile: string | null;
	startWave: number;
	subtitle: string;
	title: string;
	waves: number | null;
	/** Set for a Steam Workshop map: the game server loads it by this id. */
	workshopId: string | null;
}

export interface PlaylistWindow {
	endsAt: string;
	entries: readonly PlaylistEntry[];
	key: string;
	modifiers: readonly ModifierId[];
	startsAt: string;
}

export interface PlaylistState {
	current: PlaylistWindow;
	next: PlaylistWindow;
	playlist: PlaylistDefinition;
}

/** What a game server should load next for its playlist. */
export interface PlaylistNextMap {
	entry: PlaylistEntry;
	modifiers: readonly ModifierId[];
	mode: "rift" | "expedition";
	playlistId: PlaylistId;
	windowEndsAt: string;
	xpMultiplier: number;
}

export const MODIFIERS: readonly ModifierDefinition[] = [
	{
		description: "Mercs deal 50% more damage and take 50% more damage.",
		id: "glass_cannon",
		label: "Glass Cannon",
		short: "+50% damage dealt and taken",
	},
	{
		description:
			"Threat tiers roll two grades higher: more Commando, Assassin and Elite robots, with more loot.",
		id: "elite_surge",
		label: "Elite Surge",
		short: "Higher threat tiers, more loot",
	},
	{
		description:
			"Gravity drops to 40%. Rocket and sticky jumps go much further.",
		id: "low_gravity",
		label: "Low Gravity",
		short: "40% gravity",
	},
	{
		description:
			"No passive health regeneration. Every robot you destroy heals you for 40 health.",
		id: "bloodlust",
		label: "Bloodlust",
		short: "Kills heal, no regen",
	},
	{
		description:
			"Downed mercs cannot be revived at their grave. They respawn at the next wave.",
		id: "hardcore",
		label: "Hardcore",
		short: "No revives",
	},
	{
		description: "Every credit you pick up is worth twice the Renown XP.",
		id: "double_xp",
		label: "Double XP",
		short: "2x XP from credits",
	},
];

export const PLAYLISTS: readonly PlaylistDefinition[] = [
	{
		accent: "red",
		cadence: "weekly",
		cadenceLabel: "New missions every Tuesday",
		description:
			"Full MvM missions. Hold the hatch through every wave, beat the boss wave and race the clock for five stars.",
		durationLabel: "35-50 min",
		id: "missions",
		label: "Missions",
		maxPlayers: 10,
		minPlayers: 1,
		mode: "rift",
		rules: [
			"Every wave of the mission, boss wave included",
			"Stars from your clear time",
			"Credits are Renown XP",
		],
		slotHours: 0,
		tagline: "Five missions a week",
		versusStock: [
			"Up to 10 mercs on the team, not 6",
			"Some robots roll a threat grade: bigger, tougher, and dropped in away from the robot spawn",
			"Your clear time earns up to five stars",
		],
		xpMultiplier: 1,
	},
	{
		accent: "blue",
		cadence: "daily",
		cadenceLabel: "New maps every day",
		description:
			"Endless waves with no bomb. Ammo never runs out and health comes back out of combat. Go as deep as you can.",
		durationLabel: "Endless",
		id: "expeditions",
		label: "Expeditions",
		maxPlayers: 10,
		minPlayers: 1,
		mode: "expedition",
		rules: [
			"Waves never end",
			"Unlimited ammo, regen out of combat",
			"Stars for every 10 waves",
		],
		slotHours: 0,
		tagline: "How deep can you go?",
		versusStock: [
			"No bomb and no hatch: the waves never stop, so there is no win, only how far you get",
			"Unlimited ammo, and health comes back after a few seconds out of combat",
			"Every 3 waves a RED Teleporter opens: bank your haul as XP, or risk it for more",
		],
		xpMultiplier: 1,
	},
	{
		accent: "gold",
		cadence: "slot",
		cadenceLabel: "New map every 2 hours",
		description:
			"Jump straight into the last three waves of a mission, boss included, with one random modifier. Ten minutes, all action.",
		durationLabel: "8-12 min",
		id: "blitz",
		label: "Blitz",
		maxPlayers: 6,
		minPlayers: 1,
		mode: "rift",
		rules: [
			"Starts at the final three waves",
			"One random modifier",
			"Starting cash for the late waves",
		],
		slotHours: 2,
		tagline: "Quick play",
		versusStock: [
			"Skips the early waves: you start at the last three, boss included",
			"Starting cash is already in hand, so you upgrade before the first robot",
			"One modifier changes the rules, such as Low Gravity or Glass Cannon",
		],
		xpMultiplier: 1.25,
	},
	{
		accent: "green",
		cadence: "daily",
		cadenceLabel: "New modifiers every day",
		description:
			"Advanced, Expert and Nightmare missions with two daily modifiers stacked on top. The hardest thing on the board, and it pays 1.5x XP.",
		durationLabel: "40-60 min",
		id: "elite",
		label: "Elite Ops",
		maxPlayers: 10,
		minPlayers: 3,
		mode: "rift",
		rules: [
			"Advanced, Expert and Nightmare missions only",
			"Two modifiers, new every day",
			"1.5x Renown XP",
		],
		slotHours: 0,
		tagline: "For full squads",
		versusStock: [
			"Advanced, Expert and Nightmare missions only, Ghost Town included",
			"Two modifiers stacked, new every day; Hardcore turns off grave revives",
			"Needs at least 3 mercs and pays 1.5x XP",
		],
		xpMultiplier: 1.5,
	},
];

export const PLAYLIST_IDS: readonly PlaylistId[] = PLAYLISTS.map(
	(playlist) => playlist.id
);

const HOUR_MS = 3_600_000;
const BLITZ_MODIFIER_POOL: readonly ModifierId[] = [
	"glass_cannon",
	"elite_surge",
	"low_gravity",
	"bloodlust",
	"double_xp",
];
const ELITE_MODIFIER_POOL: readonly ModifierId[] = [
	"glass_cannon",
	"elite_surge",
	"low_gravity",
	"bloodlust",
	"hardcore",
];

export function isPlaylistId(value: unknown): value is PlaylistId {
	return (
		typeof value === "string" &&
		(PLAYLIST_IDS as readonly string[]).includes(value)
	);
}

export function isModifierId(value: unknown): value is ModifierId {
	return (
		typeof value === "string" && MODIFIERS.some((entry) => entry.id === value)
	);
}

export function playlistById(id: PlaylistId): PlaylistDefinition {
	const playlist = PLAYLISTS.find((entry) => entry.id === id);
	if (!playlist) {
		throw new Error(`Unknown playlist: ${id}`);
	}
	return playlist;
}

export function modifierById(id: ModifierId): ModifierDefinition {
	const modifier = MODIFIERS.find((entry) => entry.id === id);
	if (!modifier) {
		throw new Error(`Unknown modifier: ${id}`);
	}
	return modifier;
}

/** Start and end of the playlist window that contains `date`. */
export function playlistWindowBounds(
	playlist: PlaylistDefinition,
	date: Date,
	operation: OperationConfig = DEFAULT_OPERATION_CONFIG
): { endsAt: Date; startsAt: Date } {
	const now = date.getTime();
	if (playlist.cadence === "slot") {
		const slotMs = Math.max(1, playlist.slotHours) * HOUR_MS;
		const start = Math.floor(now / slotMs) * slotMs;
		return { endsAt: new Date(start + slotMs), startsAt: new Date(start) };
	}
	const resetHour = Math.min(23, Math.max(0, operation.dailyResetHourUtc));
	let start = Date.UTC(
		date.getUTCFullYear(),
		date.getUTCMonth(),
		date.getUTCDate(),
		resetHour
	);
	if (start > now) {
		start -= DAY_MS;
	}
	if (playlist.cadence === "daily") {
		return { endsAt: new Date(start + DAY_MS), startsAt: new Date(start) };
	}
	const resetDay = ((Math.trunc(operation.weeklyResetDayUtc) % 7) + 7) % 7;
	const daysSinceReset = (new Date(start).getUTCDay() - resetDay + 7) % 7;
	start -= daysSinceReset * DAY_MS;
	return { endsAt: new Date(start + 7 * DAY_MS), startsAt: new Date(start) };
}

function candidateWaves(candidate: RotationCandidate): number {
	return candidate.kind === "aot"
		? candidate.route.waves
		: candidate.mission.waves;
}

function candidatePopfile(candidate: RotationCandidate): string {
	return candidate.kind === "aot"
		? candidate.route.popfile
		: candidate.mission.popfile;
}

function candidateTitle(candidate: RotationCandidate): string {
	return candidate.kind === "aot"
		? candidate.route.label
		: candidate.mission.name;
}

function playlistEntry(
	playlistId: PlaylistId,
	candidate: RotationCandidate,
	mode: "rift" | "expedition",
	contractId: string | null,
	startWave: number
): PlaylistEntry {
	const mapId = rotationCandidateMapId(candidate);
	const mapLabel = findMapById(mapId)?.label ?? mapId;
	const waves = mode === "expedition" ? null : candidateWaves(candidate);
	const popfile = candidatePopfile(candidate);
	let subtitle = `${waves} waves · ${mapLabel}`;
	if (mode === "expedition") {
		subtitle = `Endless · ${mapLabel}`;
	} else if (startWave > 1 && waves) {
		subtitle = `Waves ${startWave}-${waves} · ${mapLabel}`;
	}
	return {
		aotRouteId: candidate.kind === "aot" ? candidate.route.id : null,
		contractId,
		difficulty:
			candidate.kind === "stock" ? candidate.mission.difficulty : null,
		id: `${playlistId}:${popfile}`,
		mapId,
		mapLabel,
		mode,
		popfile,
		startWave,
		subtitle,
		title: mode === "expedition" ? mapLabel : candidateTitle(candidate),
		waves,
		workshopId: findWorkshopMap(mapId)?.workshopId ?? null,
	};
}

function pickModifiers(
	pool: readonly ModifierId[],
	index: number,
	count: number
): readonly ModifierId[] {
	const picked: ModifierId[] = [];
	const wanted = Math.min(count, pool.length);
	for (let step = 0; picked.length < wanted && step < pool.length * 4; step++) {
		const modifier = cycleItem(pool, index * 3 + step * 2 + step * step);
		if (!picked.includes(modifier)) {
			picked.push(modifier);
		}
	}
	return picked;
}

function playlistWindowAt(
	playlist: PlaylistDefinition,
	date: Date,
	config: RenownAdminConfig
): PlaylistWindow {
	const { endsAt, startsAt } = playlistWindowBounds(
		playlist,
		date,
		config.operation
	);
	const candidates = configuredRotationCandidates(config);
	let entries: readonly PlaylistEntry[] = [];
	let modifiers: readonly ModifierId[] = [];
	let key = startsAt.toISOString();
	if (playlist.id === "missions") {
		const count = Math.min(
			5,
			Math.max(1, Math.trunc(config.operation.weeklyMissionCount))
		);
		entries = pickDistinctCandidates(
			candidates,
			weeklyIndex(startsAt),
			count
		).map((candidate, index) =>
			playlistEntry(
				"missions",
				candidate,
				"rift",
				createWeeklyRotationFromCandidate(
					candidate,
					startsAt,
					index,
					config,
					count
				).mission.id,
				1
			)
		);
		key = weekKey(startsAt);
	} else if (playlist.id === "expeditions") {
		const count = Math.min(
			2,
			Math.max(1, Math.trunc(config.operation.dailyExpeditionCount))
		);
		entries = pickDistinctCandidates(candidates, dayIndex(startsAt), count).map(
			(candidate) =>
				playlistEntry(
					"expeditions",
					candidate,
					"expedition",
					createDailyRotationFromCandidate(
						candidate,
						startsAt,
						"expedition",
						config
					).contract.id,
					1
				)
		);
		key = dateKey(startsAt);
	} else if (playlist.id === "blitz") {
		const pool = candidates.filter(
			(candidate) => candidateWaves(candidate) >= 4
		);
		const usable = pool.length > 0 ? pool : candidates;
		const slot = Math.floor(
			startsAt.getTime() / (Math.max(1, playlist.slotHours) * HOUR_MS)
		);
		entries = pickDistinctCandidates(usable, slot * 7, 2).map((candidate) =>
			playlistEntry(
				"blitz",
				candidate,
				"rift",
				null,
				Math.max(1, candidateWaves(candidate) - 2)
			)
		);
		modifiers = pickModifiers(BLITZ_MODIFIER_POOL, slot, 1);
		key = `slot-${slot}`;
	} else {
		const hard = candidates.filter(
			(candidate) =>
				candidate.kind === "stock" &&
				(candidate.mission.difficulty === "advanced" ||
					candidate.mission.difficulty === "expert" ||
					// Ghost Town's Caliginous Caper: one 911-robot wave.
					candidate.mission.difficulty === "nightmare")
		);
		const usable = hard.length > 0 ? hard : candidates;
		entries = pickDistinctCandidates(usable, weeklyIndex(startsAt) * 3, 3).map(
			(candidate) => playlistEntry("elite", candidate, "rift", null, 1)
		);
		modifiers = pickModifiers(ELITE_MODIFIER_POOL, dayIndex(startsAt), 2);
		key = dateKey(startsAt);
	}
	return {
		endsAt: endsAt.toISOString(),
		entries,
		key,
		modifiers,
		startsAt: startsAt.toISOString(),
	};
}

function enabledPlaylists(
	config: RenownAdminConfig
): readonly PlaylistDefinition[] {
	const enabled = config.enabledPlaylistIds?.filter(isPlaylistId);
	if (!enabled || enabled.length === 0) {
		return PLAYLISTS;
	}
	return PLAYLISTS.filter((playlist) => enabled.includes(playlist.id));
}

/** The current and next window of every enabled playlist. */
export function getPlaylistStates(
	date: Date,
	config?: Partial<RenownAdminConfig>
): readonly PlaylistState[] {
	const resolved = resolveAdminConfig(config);
	return enabledPlaylists(resolved).map((playlist) => {
		const current = playlistWindowAt(playlist, date, resolved);
		const next = playlistWindowAt(playlist, new Date(current.endsAt), resolved);
		return { current, next, playlist };
	});
}

export function getPlaylistState(
	playlistId: PlaylistId,
	date: Date,
	config?: Partial<RenownAdminConfig>
): PlaylistState {
	const resolved = resolveAdminConfig(config);
	const playlist = playlistById(playlistId);
	const current = playlistWindowAt(playlist, date, resolved);
	const next = playlistWindowAt(playlist, new Date(current.endsAt), resolved);
	return { current, next, playlist };
}

/**
 * The map a server on `playlistId` should load after the current one. The
 * popfile is the exact match (one map can host several missions); the map id
 * is the fallback. An unknown or out-of-window map starts the window over.
 */
export function getPlaylistNextMap(
	playlistId: PlaylistId,
	date: Date,
	current: { mapId?: string | null; popfile?: string | null } = {},
	config?: Partial<RenownAdminConfig>
): PlaylistNextMap {
	const state = getPlaylistState(playlistId, date, config);
	const entries = state.current.entries;
	let index = current.popfile
		? entries.findIndex((entry) => entry.popfile === current.popfile)
		: -1;
	if (index < 0 && current.mapId) {
		index = entries.findIndex((entry) => entry.mapId === current.mapId);
	}
	const entry = cycleItem(entries, index + 1);
	const doubled = state.current.modifiers.includes("double_xp") ? 2 : 1;
	return {
		entry,
		modifiers: state.current.modifiers,
		mode: entry.mode,
		playlistId,
		windowEndsAt: state.current.endsAt,
		xpMultiplier: state.playlist.xpMultiplier * doubled,
	};
}

/* -------------------------------------------------------------------------- */
/* Lobby and queue                                                            */
/* -------------------------------------------------------------------------- */

/**
 * What the queue is doing for one player.
 * - `searching`: waiting for a slot on a live server.
 * - `starting`: a server is being started for the playlist.
 * - `ready`: a slot is held for the player, who can join now.
 */
export type QueueStage = "searching" | "starting" | "ready";

/**
 * Whether servers can be started on demand for a playlist.
 * - `off`: this deployment cannot start servers.
 * - `idle`: a server can be started when a player queues.
 * - `starting`: a server is on its way up.
 * - `busy`: every on-demand server is already in use.
 */
export type FleetState = "off" | "idle" | "starting" | "busy";

/** The slot the queue holds for a player on a live server. */
export interface QueueMatch {
	connectAddress: string;
	/** After this time the slot goes to the next player in the queue. */
	expiresAt: string;
	label: string;
	serverId: string;
}

export interface QueueTicket {
	/** Seconds until a starting server should be up; null when unknown. */
	etaSeconds: number | null;
	joinedAt: string;
	match: QueueMatch | null;
	/** Display names of the mercs waiting on this playlist, oldest first. */
	mercs: readonly string[];
	playlistId: PlaylistId;
	/** The player's place in the playlist queue, starting at 1. */
	position: number;
	stage: QueueStage;
}

/** One playlist as the lobby shows it to every visitor. */
export interface LobbyPlaylist {
	/** Seconds until a starting server should be up; null when unknown. */
	etaSeconds: number | null;
	fleet: FleetState;
	/** Open slots across the live servers of the playlist. */
	openSlots: number;
	playlistId: PlaylistId;
	/** Mercs waiting in the queue, not counting those with a held slot. */
	queued: number;
	/** Live servers on the playlist, full ones included. */
	servers: number;
}

export interface LobbyState {
	generatedAt: string;
	playlists: readonly LobbyPlaylist[];
}

/** The answer of every queue endpoint: the lobby and the caller's ticket. */
export interface QueueStatus {
	lobby: LobbyState;
	ticket: QueueTicket | null;
}

/**
 * Whether a player can queue for a playlist: there is a live server to wait
 * for, or one can be started. Otherwise a queue would never end.
 */
export function canQueue(playlist: LobbyPlaylist): boolean {
	return playlist.servers > 0 || playlist.fleet !== "off";
}
