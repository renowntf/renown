// The season, holiday, bars, party and boss sizing sections of the admin
// tunables. Each default is the constant the rules already use. Listed in
// order in tunables-sections.ts.

import {
	ROTATION_DAMAGE_PER_CLEAR,
	ROTATION_REPAIR_SHARE,
	ROTATION_SEASON_CLEARS,
	ROTATION_WEEKLY_CLEARS,
} from "./community-goals-rotation-config";
import { QUEUE_PENALTIES_DEFAULT } from "./conduct";
import { COSMETIC_CATALOG } from "./cosmetics";
import { BAR_EARNINGS, BAR_WAVES_PER_RUN } from "./cosmetics/bars";
import { EXPEDITION_LIMITS } from "./expeditions";
import {
	bool,
	dateText,
	enumList,
	idMap,
	int,
	texts,
	xp,
} from "./lib/tunable-fields";
import {
	BIG_SQUAD_TEAM_SIZE,
	PARTY_MAX_INVITES,
	PARTY_MAX_MEMBERS,
	STOCK_TEAM_SIZE,
} from "./party";
import { MAX_PASS_LEVELS } from "./season-pass";
import { SANTA_HAT, SMISSMAS_CONTRACTS, SMISSMAS_YEAR } from "./smissmas";
import type { TunableSection } from "./tunables-fields";

/** The months as the season schedule names them (season-schedule.ts):
 * October is Scream Fortress and December is Smissmas, TF2's own events. */
const SEASON_MONTH_NAMES: readonly string[] = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"Scream Fortress",
	"November",
	"Smissmas",
];

/** The holiday dress of a season by the month it starts in, as
 * battlePassThemeOf (season-pass.ts) reads a month: June to August summer,
 * October Halloween, December winter (Smissmas). */
const SEASON_MONTH_THEMES: readonly string[] = [
	"foundry",
	"foundry",
	"foundry",
	"foundry",
	"foundry",
	"summer",
	"summer",
	"summer",
	"foundry",
	"halloween",
	"foundry",
	"winter",
];

export const SEASON_THEME_IDS: readonly string[] = [
	"foundry",
	"halloween",
	"summer",
	"winter",
];

/** The season pass curve (battlePassXpForLevel in season-pass-levels.ts): 750 XP a
 * level up to level 26, 1,250 after. */
const PASS_EARLY_XP = 750;
const PASS_LATE_XP = 1250;
const PASS_LATE_FROM = 26;

/** Playlist team sizes (PLAYLISTS in index.ts). */
const PLAYLIST_SIZES = {
	blitzMax: 6,
	eliteMax: 10,
	eliteMin: 3,
	expeditionsMax: EXPEDITION_LIMITS.maxMercs,
	missionsMax: 10,
} as const;

/** Smissmas on TF2's calendar: 1 December to 7 January (getSeasonalTheme). */
const SMISSMAS_START = `${SMISSMAS_YEAR}-12-01`;
const SMISSMAS_END = `${SMISSMAS_YEAR + 1}-01-07`;

/** Items of the Mann Co. Catalog sold for bars: the only items with a price. */
export const BAR_PRICED_ITEM_IDS: readonly string[] = COSMETIC_CATALOG.filter(
	(item) => item.source.kind === "bars"
).map((item) => item.id);

const SMISSMAS_CONTRACT_IDS: readonly string[] = SMISSMAS_CONTRACTS.map(
	(contract) => contract.id
);

export const SMISSMAS_SECTION: TunableSection = {
	fields: [
		{
			default: "auto",
			help: "auto: by the dates below. on and off hold it whatever the date.",
			key: "theme",
			kind: "enum",
			label: "Smissmas",
			options: ["auto", "on", "off"],
		},
		dateText("startDate", "First day", SMISSMAS_START),
		dateText("endDate", "Last day", SMISSMAS_END),
		int(
			"year",
			"The year on the hat and the contracts",
			SMISSMAS_YEAR,
			2026,
			2100
		),
		int(
			"hatPassLevel",
			"Season pass level that gives the Santa hat",
			SANTA_HAT.passLevel,
			1,
			100
		),
		idMap({
			help: "Per Smissmas contract id, its goal in place of the built-in one.",
			item: "int",
			key: "contractGoals",
			keys: SMISSMAS_CONTRACT_IDS,
			label: "Contract goals",
			max: 1_000_000_000,
			min: 1,
		}),
	],
	group: "holidays",
	id: "smissmas",
	label: "Smissmas",
	plugin: true,
	public: true,
};

/** Australium bars an earning pays, from 0 to 1,000. */
function barEarning(key: string, label: string, value: number) {
	return int(key, label, value, 0, 1000, { unit: "bars" });
}

export const COSMETICS_SECTION: TunableSection = {
	fields: [
		int("wave", "Australium bars per cleared wave", BAR_EARNINGS.wave, 0, 100, {
			unit: "bars",
		}),
		int("wavesPerRun", "Waves a run pays bars for", BAR_WAVES_PER_RUN, 0, 100),
		barEarning(
			"dailyContract",
			"Australium bars per daily contract",
			BAR_EARNINGS.dailyContract
		),
		barEarning(
			"weeklyContract",
			"Australium bars per weekly contract",
			BAR_EARNINGS.weeklyContract
		),
		barEarning(
			"missionContract",
			"Australium bars per mission contract",
			BAR_EARNINGS.missionContract
		),
		barEarning(
			"seasonContract",
			"Australium bars per season contract",
			BAR_EARNINGS.seasonContract
		),
		barEarning(
			"extraction",
			"Australium bars per banked extraction haul",
			BAR_EARNINGS.extraction
		),
		barEarning(
			"fiveStarClear",
			"Australium bars per 5-star mission clear",
			BAR_EARNINGS.fiveStarClear
		),
		barEarning(
			"tenSeasonLevels",
			"Australium bars every 10 season levels",
			BAR_EARNINGS.tenSeasonLevels
		),
		barEarning(
			"careerLevel",
			"Australium bars per career level",
			BAR_EARNINGS.careerLevel
		),
		barEarning(
			"seasonLevel",
			"Australium bars per season level",
			BAR_EARNINGS.seasonLevel
		),
		barEarning(
			"chaosCrystal",
			"Australium bars in a Cursed robot's crystal",
			BAR_EARNINGS.chaosCrystal
		),
		idMap({
			help: "Per catalog item id, its price in Australium bars. Only items sold for bars have one; nothing is sold for money.",
			item: "int",
			key: "prices",
			keys: BAR_PRICED_ITEM_IDS,
			label: "Catalog prices",
			max: 100_000,
			min: 0,
			unit: "bars",
		}),
	],
	group: "cosmetics",
	id: "cosmetics",
	label: "Australium bars and catalog prices",
	plugin: false,
	public: true,
};

export const PARTY_SECTION: TunableSection = {
	fields: [
		int(
			"maxMembers",
			"Most mercs in a party",
			PARTY_MAX_MEMBERS,
			2,
			PARTY_MAX_MEMBERS
		),
		int("maxInvites", "Invites out at one time", PARTY_MAX_INVITES, 1, 32),
		int("stockTeamSize", "Team size without Big Squad", STOCK_TEAM_SIZE, 1, 10),
		int(
			"bigSquadTeamSize",
			"Team size with Big Squad",
			BIG_SQUAD_TEAM_SIZE,
			1,
			10
		),
		int(
			"missionsMaxPlayers",
			"Missions: most mercs",
			PLAYLIST_SIZES.missionsMax,
			1,
			10
		),
		int(
			"expeditionsMaxPlayers",
			"Expeditions: most mercs on a server",
			PLAYLIST_SIZES.expeditionsMax,
			1,
			100
		),
		int("blitzMaxPlayers", "Blitz: most mercs", PLAYLIST_SIZES.blitzMax, 1, 10),
		int(
			"eliteMaxPlayers",
			"Elite Ops: most mercs",
			PLAYLIST_SIZES.eliteMax,
			1,
			10
		),
		int(
			"eliteMinPlayers",
			"Elite Ops: mercs to start",
			PLAYLIST_SIZES.eliteMin,
			1,
			10
		),
		bool(
			"queuePenalties",
			"Queue penalties: cooldowns for leaving runs and missing matches",
			QUEUE_PENALTIES_DEFAULT
		),
	],
	group: "parties",
	id: "party",
	label: "Party and team size per mode",
	plugin: true,
	public: true,
};

/** Private servers of the Renown Pass (private-server.ts). */
export const PRIVATE_SERVERS_SECTION: TunableSection = {
	fields: [
		int("keepPublic", "Public servers that always stay", 1, 0, 32, {
			help: "Nobody can open a private server when fewer live public servers would be left. 0 lets the last one go private.",
		}),
	],
	group: "parties",
	id: "privateServers",
	label: "Private servers",
	plugin: false,
	public: false,
};

export const SEASONS_SECTION: TunableSection = {
	fields: [
		int("lengthMonths", "Months a season runs (automated schedule)", 1, 1, 12, {
			unit: "months",
		}),
		int("startDay", "Day of the month a season starts", 0, 0, 28, {
			help: "0 keeps the day of the saved season's start date.",
		}),
		texts(
			"monthNames",
			"Season names by the month it starts, January to December",
			SEASON_MONTH_NAMES,
			32,
			12,
			12,
			'Read as "Season 5 · Smissmas 2026".'
		),
		enumList({
			default: SEASON_MONTH_THEMES,
			help: "The holiday dress of a season by the month it starts, January to December.",
			key: "monthThemes",
			label: "Holiday theme by month",
			maxItems: 12,
			minItems: 12,
			options: SEASON_THEME_IDS,
		}),
		bool("resetXp", "A new season resets season XP", true),
		bool("resetPassLevel", "A new season resets the season pass level", true),
		bool("resetContracts", "A new season pays season contracts again", true),
		bool(
			"resetLeaderboard",
			"A new season starts a new season leaderboard",
			true
		),
		// The pass length is the season config's passLevels (the Season
		// card), not a tunable: these set only the XP curve.
		xp("passEarlyXp", "XP per pass level, early levels", PASS_EARLY_XP),
		xp("passLateXp", "XP per pass level, later levels", PASS_LATE_XP),
		int(
			"passLateFrom",
			"First level that costs the later XP",
			PASS_LATE_FROM,
			2,
			MAX_PASS_LEVELS + 1,
			{
				help: "Past the season's last pass level, every level costs the early XP.",
			}
		),
	],
	group: "seasons",
	id: "seasons",
	label: "Season schedule, resets and pass",
	plugin: true,
	public: true,
};

export const COMMUNITY_GOALS_SECTION: TunableSection = {
	fields: [
		int(
			"weeklyClears",
			"Mission clears a week the weekly boss is sized for",
			ROTATION_WEEKLY_CLEARS,
			1,
			100_000
		),
		int(
			"seasonClears",
			"Mission clears in 30 days the season boss is sized for",
			ROTATION_SEASON_CLEARS,
			1,
			1_000_000
		),
		int(
			"damagePerClear",
			"Damage one merc's mission clear deals",
			ROTATION_DAMAGE_PER_CLEAR,
			1,
			1_000_000
		),
		{
			default: ROTATION_REPAIR_SHARE,
			help: "Share of its health a rotation boss repairs over a whole fight.",
			key: "repairShare",
			kind: "number",
			label: "Repairs",
			max: 0.5,
			min: 0,
		},
	],
	group: "bosses",
	id: "communityGoals",
	label: "Boss rotation sizing",
	plugin: false,
	public: true,
};
