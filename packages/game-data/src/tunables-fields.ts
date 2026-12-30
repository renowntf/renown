// Admin tunables: the shapes. A section declares its fields (kind, range,
// default); TunableValues holds every value by section and key, and
// TunableOverrides what an admin set. The sections are in
// tunables-sections.ts, the checks in tunables-field-check.ts.

import type { BotMultiplierSettings } from "./bot-multiplier";
import type { HonorRules } from "./honors";
import type { LevelTuning } from "./levels";

export type TunableKind =
	| "bool"
	| "enum"
	| "int"
	| "list"
	| "map"
	| "number"
	| "text";

interface TunableFieldBase {
	/** One line under the field, for the admin form. */
	help?: string;
	key: string;
	label: string;
	/** "xp", "bars", "seconds"...: shown next to the number. */
	unit?: string;
}

/** A whole number (`int`) or any number (`number`), from min to max. */
export interface TunableNumberField extends TunableFieldBase {
	default: number;
	kind: "int" | "number";
	max: number;
	min: number;
}

export interface TunableBoolField extends TunableFieldBase {
	default: boolean;
	kind: "bool";
}

/** Text of at most maxLength characters. `date` is YYYY-MM-DD. */
export interface TunableTextField extends TunableFieldBase {
	default: string;
	format?: "date";
	kind: "text";
	maxLength: number;
}

export interface TunableEnumField extends TunableFieldBase {
	default: string;
	kind: "enum";
	options: readonly string[];
}

/**
 * A list of numbers, lines or options. A list with minItems equal to
 * maxItems has one entry per thing (five ranks: five numbers).
 */
export interface TunableListField extends TunableFieldBase {
	default: readonly (number | string)[];
	item: "enum" | "int" | "number" | "text";
	kind: "list";
	/** Each number from min to max. */
	max?: number;
	maxItems: number;
	/** Each line at most this long. */
	maxLength?: number;
	min?: number;
	minItems: number;
	/** For item "enum". */
	options?: readonly string[];
}

/**
 * Overrides by id: a number per id (`int`) or a list of `listLength` numbers
 * per id (`intList`). Ids are `keys` when the list is fixed. An id that is
 * not in the map keeps its built-in value.
 */
export interface TunableMapField extends TunableFieldBase {
	default: Readonly<Record<string, number | readonly number[]>>;
	item: "int" | "intList";
	keys: readonly string[];
	kind: "map";
	listLength?: number;
	max: number;
	maxEntries: number;
	min: number;
}

export type TunableField =
	| TunableBoolField
	| TunableEnumField
	| TunableListField
	| TunableMapField
	| TunableNumberField
	| TunableTextField;

export type TunableGroupId =
	| "bosses"
	| "cosmetics"
	| "duty"
	| "holidays"
	| "parties"
	| "plugin"
	| "progression"
	| "recruitment"
	| "seasons";

export const TUNABLE_GROUPS: readonly { id: TunableGroupId; label: string }[] =
	[
		{ id: "progression", label: "Progression" },
		{ id: "duty", label: "Daily duty" },
		{ id: "recruitment", label: "Recruitment and service" },
		{ id: "seasons", label: "Seasons" },
		{ id: "bosses", label: "Boss fights" },
		{ id: "holidays", label: "Holidays" },
		{ id: "cosmetics", label: "Cosmetics and bars" },
		{ id: "parties", label: "Parties and team size" },
		{ id: "plugin", label: "Game servers" },
	];

export interface TunableSection {
	fields: readonly TunableField[];
	group: TunableGroupId;
	id: TunableSectionId;
	label: string;
	/** Game servers get it in their sync answer. */
	plugin: boolean;
	/** The site gets it from GET /api/renown/tunables. */
	public: boolean;
}

export type TunableSectionId = keyof TunableValues;

/** Every tunable value, by section and key. */
export interface TunableValues {
	achievements: { tierXp: readonly number[] };
	/** The Bot Multiplier modifiers, 2x to 10x Bots (bot-multiplier.ts). */
	botMultiplier: BotMultiplierSettings;
	classMastery: { grandXp: number; rankXp: readonly number[] };
	collectorLevel: {
		costBase: number;
		costStep: number;
		gradePoints: number;
		imprintPoints: number;
		maxLevel: number;
		medalPoints: number;
		robotPoints: readonly number[];
		spellPoints: number;
		stampCompletePoints: number;
		stampPoints: number;
		tokenPoints: readonly number[];
	};
	communityGoals: {
		damagePerClear: number;
		repairShare: number;
		seasonClears: number;
		weeklyClears: number;
	};
	/** Prestige, season stars, class and weapon levels (levels.ts). */
	levels: LevelTuning;
	cosmetics: {
		careerLevel: number;
		chaosCrystal: number;
		dailyContract: number;
		extraction: number;
		fiveStarClear: number;
		missionContract: number;
		prices: Readonly<Record<string, number>>;
		seasonContract: number;
		seasonLevel: number;
		tenSeasonLevels: number;
		wave: number;
		wavesPerRun: number;
		weeklyContract: number;
	};
	dailyDuty: {
		bannerXpPercent: number;
		boostHours: number;
		cardBoostHours: number;
		cardDays: number;
		maxBanners: number;
		maxRerolls: number;
		maxSlips: number;
		punchBars: number;
		punchXp: number;
	};
	party: {
		bigSquadTeamSize: number;
		blitzMaxPlayers: number;
		eliteMaxPlayers: number;
		eliteMinPlayers: number;
		expeditionsMaxPlayers: number;
		maxInvites: number;
		maxMembers: number;
		missionsMaxPlayers: number;
		/** Queue cooldowns and offences (conduct.ts); off while the queue
		 * is mended (#84). */
		queuePenalties: boolean;
		stockTeamSize: number;
	};
	/** XP for play and Elite XP (tunables-sections-play.ts). */
	playXp: {
		afkShare: number;
		eliteLimit: number;
		elitePerSecond: number;
		giantAssist: number;
		giantKill: number;
		playerAssist: number;
		playerKill: number;
		robotAssist: number;
		robotKill: number;
		time: number;
	};
	plugin: {
		advertLines: readonly string[];
		advertsAlchemy: boolean;
		advertsEnabled: boolean;
		advertsInterval: number;
		afkMinutes: number;
		afkMinutesExpeditions: number;
		chatTitles: boolean;
		extractionEnabled: boolean;
		extractionEvery: number;
		extractionSeconds: number;
		extractionWindow: number;
		weaponMastery: boolean;
	};
	/** Daily honours and region Warlords (honors.ts). */
	honors: HonorRules;
	privateServers: {
		/** Public servers that always stay for everyone else. */
		keepPublic: number;
	};
	recruitment: {
		checkInXp: number;
		earlyRewards: boolean;
		orderXp: Readonly<Record<string, number>>;
		referralSteamXp: number;
		referralXp: number;
		referralXpCap: number;
		streakDays: readonly number[];
		streakXp: readonly number[];
	};
	robotTiers: {
		dropChance: readonly number[];
		gradeSplit: readonly number[];
		health: readonly number[];
		maxGiantHealth: number;
		maxGiantScale: number;
		maxScale: number;
		modes: readonly string[];
		perMilleCap: number;
		perMilleStart: number;
		perMilleStep: number;
		scale: readonly number[];
		xp: readonly number[];
	};
	robotBounties: {
		enabled: boolean;
		headlinerBossXp: number;
		headlinerXp: number;
		regularXp: number;
	};
	seasons: {
		lengthMonths: number;
		monthNames: readonly string[];
		monthThemes: readonly string[];
		passLateFrom: number;
		passLateXp: number;
		passEarlyXp: number;
		resetContracts: boolean;
		resetLeaderboard: boolean;
		resetPassLevel: boolean;
		resetXp: boolean;
		startDay: number;
	};
	serviceBadges: { maxYears: number; xp: number };
	smissmas: {
		contractGoals: Readonly<Record<string, number>>;
		endDate: string;
		hatPassLevel: number;
		startDate: string;
		theme: string;
		year: number;
	};
	streakRewards: {
		bannerDay: number;
		bannerXp: number;
		barsDay: number;
		bigBarsDay: number;
		boostDay: number;
		rerollDay: number;
		slipDay: number;
	};
	weaponMastery: {
		milestoneTitles: readonly string[];
		milestoneXp: readonly number[];
		quartermasterXp: number;
		rankXp: readonly number[];
		stepGoals: Readonly<Record<string, readonly number[]>>;
	};
}

/** What an admin set: any section, any of its keys. */
export type TunableOverrides = {
	readonly [S in TunableSectionId]?: Partial<TunableValues[S]>;
};
