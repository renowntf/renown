import {
	MVM_MAP_CONTRACTS,
	MVM_MISSION_CONTRACTS,
	MVM_MISSIONS,
} from "./mvm-missions";
import type { MvmMissionDefinition } from "./mvm-missions";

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
	| "ducksEarned";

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
	seasonLevel: number;
	seasonGrade: CasualGrade;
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
	ownedSpellItems: readonly string[];
	online: boolean;
	spellShards: number;
	spellTokens: readonly SpellId[];
	statDisplays: readonly ProfileStatDisplay[];
	title: string;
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
	contract: ContractDefinition;
	dateKey: string;
	label: string;
	map: MapDefinition;
	mode: GameModeId;
}

export interface WeeklyRotation {
	label: string;
	map: MapDefinition;
	mission: ContractDefinition;
	mode: GameModeId;
	rift: ContractDefinition;
	weekKey: string;
}

export interface PortalSnapshot {
	activity: readonly ActivityServer[];
	botTiers: readonly BotTierDefinition[];
	defaultStats: PlayerStats;
	duckPassRewards: readonly DuckPassReward[];
	featuredEvent: FeaturedBonusEvent;
	featuredModes: readonly ModeDefinition[];
	leaderboards: LeaderboardSnapshot;
	mapContracts: readonly ContractDefinition[];
	masteryContracts: readonly MasteryContractDefinition[];
	missionCatalog: readonly MvmMissionDefinition[];
	missionContracts: readonly ContractDefinition[];
	profile: ProfileSnapshot;
	progression: ProgressionSnapshot;
	recentRuns: readonly RunSession[];
	season: SeasonConfig;
	seasonalTheme: SeasonalThemeDefinition;
	seasonContracts: readonly SeasonContractDefinition[];
	spellShop: readonly SpellShopItem[];
	shopItems: readonly ShopItem[];
	spells: readonly SpellDefinition[];
	today: DailyRotation;
	tokenCatalog: readonly TokenDefinition[];
	tokenRecipes: readonly TokenRecipe[];
	tokenTiers: readonly TokenTierDefinition[];
	week: WeeklyRotation;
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
	{
		accent: "gold",
		cadence: "Weekly map set",
		description:
			"AOT-style PvE on standard TF2 maps with a rotating objective and breach points.",
		eyebrow: "PvE invasion",
		id: "aot",
		label: "Attack on Teufort",
		objective: "Clear the invasion before Teufort falls",
		playerCount: "1-12 mercs",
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
		modes: ["aot"],
		origin: "Teufort",
		source: "standard",
		threat: "Objective chain and breach points",
	},
	{
		id: "koth_viaduct",
		label: "Viaduct",
		modes: ["aot"],
		origin: "Arctic",
		source: "standard",
		threat: "Open point, sudden flanks",
	},
	{
		id: "pl_upward",
		label: "Upward",
		modes: ["aot"],
		origin: "Badlands",
		source: "standard",
		threat: "Payload route invasion",
	},
] as const satisfies readonly MapDefinition[];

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
		mode: "aot",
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
	mode:
		index % 4 === 0
			? ("expedition" as const)
			: index % 5 === 0
				? ("aot" as const)
				: ("rift" as const),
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
	mode:
		index % 3 === 0
			? ("rift" as const)
			: index % 3 === 1
				? ("expedition" as const)
				: ("aot" as const),
	progress: Math.floor(goal * 0.58),
	reward: SEASON_REWARD(`${className} specialist`),
	season: "season-0",
	statKey,
	title: `${weaponName} mastery`,
	weaponName,
})) as readonly MasteryContractDefinition[];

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
	career: [
		{ displayName: "MannCoMike", rank: 1, unit: "level", value: 128 },
		{ displayName: "Jax", rank: 2, unit: "level", value: 32 },
		{ displayName: "SteelToe", rank: 3, unit: "level", value: 29 },
	],
	mission: [
		{
			displayName: "MannCoMike",
			mapId: "mvm_mannworks",
			mode: "rift",
			rank: 1,
			unit: "seconds",
			value: 1122,
		},
		{
			displayName: "Jax",
			mapId: "mvm_mannworks",
			mode: "rift",
			rank: 2,
			unit: "seconds",
			value: 1211,
		},
		{
			displayName: "SteelToe",
			mapId: "mvm_mannworks",
			mode: "rift",
			rank: 3,
			unit: "seconds",
			value: 1323,
		},
	],
	season: [
		{
			displayName: "MannCoMike",
			mode: "rift",
			rank: 1,
			unit: "level",
			value: 96,
		},
		{
			displayName: "Jax",
			mode: "expedition",
			rank: 2,
			unit: "level",
			value: 82,
		},
		{ displayName: "BluShift", mode: "aot", rank: 3, unit: "level", value: 77 },
	],
	wave: [
		{
			displayName: "MannCoMike",
			mapId: "mvm_ghost_town",
			mode: "expedition",
			rank: 1,
			unit: "waves",
			value: 42,
		},
		{
			displayName: "Jax",
			mapId: "mvm_ghost_town",
			mode: "expedition",
			rank: 2,
			unit: "waves",
			value: 38,
		},
		{
			displayName: "BluShift",
			mapId: "mvm_ghost_town",
			mode: "expedition",
			rank: 3,
			unit: "waves",
			value: 34,
		},
	],
};

export const DEFAULT_FEATURED_EVENT: FeaturedBonusEvent = {
	description: "2x XP from MvM credits picked up on the featured Mission map.",
	endsAt: "2026-09-01T06:00:00.000Z",
	id: "credit-surge-season-0",
	label: "Credit Surge",
	mapId: "mvm_mannworks",
	mode: "rift",
	multiplier: 2,
};
export const DEFAULT_PROFILE: ProfileSnapshot = {
	badges: [
		"Mission runner",
		"Giant slayer",
		"Portal regular",
		"Token smith",
		"Hatch guardian",
	],
	currentActivity: {
		mapId: "mvm_mannworks",
		mission: "Machine Massacre",
		mode: "rift",
		serverId: "missions-chicago",
		serverLabel: "Missions · Chicago",
		status: "Wave 04 · boss route warming",
	},
	displayName: "Mercenary Jax",
	equippedSpell: "fireball",
	ownedSpellItems: [],
	online: true,
	spellShards: 96,
	spellTokens: ["fireball", "healing_aura"],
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
	title: "Foundry rat",
};
export const DEFAULT_ACTIVITY: readonly ActivityServer[] = [
	{
		connectAddress: null,
		id: "missions-chicago",
		label: "Missions · Chicago",
		mapId: "mvm_mannworks",
		maxPlayers: 10,
		members: [
			{ displayName: "MannCoMike", status: "Wave 04" },
			{ displayName: "Jax", status: "Wave 04" },
			{ displayName: "BluShift", status: "Wave 04" },
		],
		mission: "Machine Massacre",
		mode: "rift",
		players: 8,
		status: "live",
	},
	{
		connectAddress: null,
		id: "expeditions-chicago",
		label: "Expeditions · Chicago",
		mapId: "mvm_ghost_town",
		maxPlayers: 10,
		members: [
			{ displayName: "SteelToe", status: "Ready" },
			{ displayName: "Niner", status: "Ready" },
		],
		mission: "Caliginous Caper",
		mode: "expedition",
		players: 4,
		status: "starting",
	},
	{
		connectAddress: null,
		id: "aot-chicago",
		label: "Attack on Teufort · Chicago",
		mapId: "cp_badlands",
		maxPlayers: 12,
		members: [
			{ displayName: "MannCoMike", status: "Breach 02" },
			{ displayName: "Jax", status: "Breach 02" },
		],
		mission: "Badlands breach",
		mode: "aot",
		players: 6,
		status: "live",
	},
];
export const DEFAULT_RUNS: readonly RunSession[] = [
	{
		completed: true,
		displayName: "MannCoMike",
		ducksEarned: 5,
		durationSeconds: 1122,
		id: "run-01",
		mapId: "mvm_mannworks",
		mission: "Machine Massacre",
		mode: "rift",
		serverLabel: "Missions · Chicago",
		stars: 5,
		wave: 8,
		waveStars: [1, 2, 3, 3, 4, 4, 5, 5],
	},
	{
		completed: true,
		displayName: "Jax",
		ducksEarned: 4,
		durationSeconds: 1211,
		id: "run-02",
		mapId: "mvm_mannworks",
		mission: "Machine Massacre",
		mode: "rift",
		serverLabel: "Missions · Chicago",
		stars: 4,
		wave: 8,
		waveStars: [1, 2, 2, 3, 3, 4, 4, 4],
	},
	{
		completed: false,
		displayName: "SteelToe",
		ducksEarned: 3,
		durationSeconds: 2680,
		id: "run-03",
		mapId: "mvm_ghost_town",
		mission: "Caliginous Caper",
		mode: "expedition",
		serverLabel: "Expeditions · Chicago",
		stars: 3,
		wave: 38,
		waveStars: [1, 1, 2, 3],
	},
	{
		completed: false,
		displayName: "BluShift",
		ducksEarned: 2,
		durationSeconds: 842,
		id: "run-04",
		mapId: "cp_badlands",
		mission: "Badlands breach",
		mode: "aot",
		serverLabel: "AOT · Chicago",
		stars: 2,
		wave: 6,
		waveStars: [1, 1, 2, 2, 2, 2],
	},
];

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

export function findMapById(mapId: string): MapDefinition | undefined {
	return MAPS.find((map) => map.id === mapId);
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

export function getPortalSnapshot(date: Date): PortalSnapshot {
	return {
		activity: DEFAULT_ACTIVITY,
		botTiers: BOT_TIERS,
		defaultStats: DEFAULT_STATS,
		duckPassRewards: DUCK_PASS_REWARDS,
		featuredEvent: DEFAULT_FEATURED_EVENT,
		featuredModes: MODES,
		leaderboards: DEFAULT_LEADERBOARDS,
		mapContracts: MVM_MAP_CONTRACTS,
		masteryContracts: MASTERY_CONTRACTS,
		missionCatalog: MVM_MISSIONS,
		missionContracts: MVM_MISSION_CONTRACTS,
		profile: DEFAULT_PROFILE,
		progression: DEFAULT_PROGRESSION,
		recentRuns: DEFAULT_RUNS,
		season: DEFAULT_SEASON,
		seasonContracts: SEASON_CONTRACTS,
		seasonalTheme: getSeasonalTheme(date),
		spellShop: SPELL_SHOP_ITEMS,
		shopItems: SHOP_ITEMS,
		spells: SPELLS,
		today: getDailyRotation(date),
		tokenCatalog: TOKEN_CATALOG,
		tokenRecipes: TOKEN_RECIPES,
		tokenTiers: TOKEN_TIERS,
		week: getWeeklyRotation(date),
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
	assists: 1194,
	backstabs: 91,
	bestWave: 38,
	bombResets: 63,
	bossDamage: 218_400,
	buildingsBuilt: 76,
	buildingsDestroyed: 94,
	captures: 19,
	creditsCollected: 12_480,
	damage: 1_286_400,
	damageTaken: 288_900,
	deaths: 86,
	ducksEarned: 68,
	giantsKilled: 88,
	headshots: 412,
	healing: 384_500,
	kills: 4281,
	missionsCompleted: 17,
	revives: 42,
	robotsKilled: 3940,
	sentryBustersDestroyed: 31,
	tanksDestroyed: 12,
	timePlayedSeconds: 188_640,
	wavesCleared: 74,
};
export const DEFAULT_PROGRESSION: ProgressionSnapshot = {
	bestWave: 38,
	careerGrade: "Freelance",
	careerLevel: 32,
	careerRank: 32,
	careerTier: 1,
	careerXp: 26_250,
	careerXpForLevel: 26_250,
	careerXpToNext: 27_500,
	duckPassLevel: 3,
	duckPassMaxLevel: 6,
	ducks: 68,
	missionsCompleted: 17,
	seasonGrade: "Civilian",
	seasonLevel: 18,
	seasonPassLevel: 18,
	seasonPassLevelCount: 100,
	seasonPassMaxLevel: 100,
	seasonTier: 1,
	seasonXp: 13_100,
	seasonXpForLevel: 12_750,
	seasonXpToNext: 13_500,
	spellShards: 96,
	teamSupportXp: 2840,
	timePlayedSeconds: 188_640,
	weeklyBoostMultiplier: 2,
	weeklyBoostUnlocked: true,
	weeklyBoostXpBank: 100_000,
	weeklyBoostXpUsed: 42_400,
	weeklyDailyStreak: 3,
	weeklyDailyStreakGoal: 3,
};
