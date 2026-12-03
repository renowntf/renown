// The game server sections of the admin tunables: the Bot Multiplier, robot
// tiers and the plugin's own rules. Their defaults are the plugin's shipped
// values. Listed in order in tunables-sections.ts.

import { DEFAULT_BOT_MULTIPLIER, HUD_WAVE_ROBOTS_MAX } from "./bot-multiplier";
import {
	bool,
	botLevels,
	decimal,
	enumList,
	int,
	ints,
	numbers,
	texts,
	XP_MAX,
} from "./lib/tunable-fields";
import type { TunableSection } from "./tunables-fields";

/** The shipped chat adverts of the plugin (renown/adverts.inc,
 * g_RenownDefaultAdverts). {alchemy} and {portal} are its placeholders. */
const PLUGIN_ADVERT_LINES: readonly string[] = [
	"Host your own TF2 server: {value}{alchemy}{reset}",
	"Your career, contracts and tokens carry over. Type {value}!renown{reset} for the menu.",
	"Every credit you pick up is XP. See what counts on this map in {value}!renown{reset} > Contracts.",
	"Every record, board and season ranking: {value}{portal}/records{reset}. Type {value}!rank{reset} for your place.",
];

/**
 * Robot tiers, as the plugin rolls them (renown/tiers.inc GetRandomTier and
 * the RENOWN_TIER_MAX_ defines, common.inc g_TierScale, g_TierHealth,
 * g_RenownTierXp and g_RenownTierDropChance). Tables run Civilian,
 * Freelance, Mercenary, Commando, Assassin, Elite; the grade split runs
 * Freelance to Elite, in percent of the tiered robots.
 */
const PLUGIN_TIERS = {
	dropChance: [14, 25, 40, 65, 100, 100],
	gradeSplit: [50, 28, 14, 6, 2],
	health: [1.0, 1.15, 1.5, 2.25, 3.5, 5.5],
	maxGiantHealth: 3.0,
	maxGiantScale: 2.2,
	maxScale: 1.9,
	modes: ["rift", "expedition", "aot"],
	perMilleCap: 280,
	perMilleStart: 110,
	perMilleStep: 9,
	scale: [1.0, 1.08, 1.18, 1.32, 1.58, 2.0],
	xp: [0, 10, 25, 60, 150, 400],
} as const;

export const BOT_MULTIPLIER_SECTION: TunableSection = {
	fields: [
		bool(
			"enabled",
			"Bot Multiplier rolls in the playlists",
			DEFAULT_BOT_MULTIPLIER.enabled
		),
		botLevels(
			"blitzLevels",
			"Blitz levels",
			DEFAULT_BOT_MULTIPLIER.blitzLevels
		),
		botLevels(
			"missionsLevels",
			"Missions levels (weekends only)",
			DEFAULT_BOT_MULTIPLIER.missionsLevels
		),
		botLevels(
			"expeditionsLevels",
			"Expeditions levels (every other day)",
			DEFAULT_BOT_MULTIPLIER.expeditionsLevels
		),
		botLevels(
			"eliteLevels",
			"Elite Ops levels",
			DEFAULT_BOT_MULTIPLIER.eliteLevels
		),
		botLevels(
			"eliteBigSquadLevels",
			"Elite Ops extra levels on Big Squad days",
			DEFAULT_BOT_MULTIPLIER.eliteBigSquadLevels,
			"6x and up only ever roll in a window with Big Squad (7 to 10 mercs)."
		),
		int(
			"cashSlope",
			"Extra cash per level",
			DEFAULT_BOT_MULTIPLIER.cashSlope,
			0,
			1,
			{
				help: "Waves pay 1 + (N - 1) x this: 0.5 makes 2x Bots pay 1.5x and 10x Bots 5.5x. Renown XP per robot follows the same factor.",
				kind: "number",
			}
		),
		int(
			"robotCap",
			"Robots alive at once",
			DEFAULT_BOT_MULTIPLIER.robotCap,
			0,
			64,
			{
				help: "0 uses the server's tested default. Always kept under the server's free player slots.",
			}
		),
		int(
			"maxRobotsPerWave",
			"Most robots in one wave",
			DEFAULT_BOT_MULTIPLIER.maxRobotsPerWave,
			100,
			HUD_WAVE_ROBOTS_MAX,
			{
				help: "A level that would make a wave bigger steps down for that mission.",
			}
		),
		bool(
			"tankHealth",
			"Tank health grows with the cash",
			DEFAULT_BOT_MULTIPLIER.tankHealth
		),
	],
	group: "plugin",
	id: "botMultiplier",
	label: "Bot Multiplier (2x to 10x Bots)",
	plugin: true,
	public: true,
};

export const ROBOT_TIERS_SECTION: TunableSection = {
	fields: [
		enumList({
			default: PLUGIN_TIERS.modes,
			help: "The modes whose robots roll a tier.",
			key: "modes",
			label: "Modes that roll tiers",
			maxItems: 3,
			minItems: 0,
			options: ["rift", "expedition", "aot"],
		}),
		int(
			"perMilleStart",
			"Tiered robots at wave 1, per thousand",
			PLUGIN_TIERS.perMilleStart,
			0,
			1000
		),
		int(
			"perMilleStep",
			"More per thousand each wave after",
			PLUGIN_TIERS.perMilleStep,
			0,
			1000
		),
		int(
			"perMilleCap",
			"Most tiered robots, per thousand",
			PLUGIN_TIERS.perMilleCap,
			0,
			1000
		),
		ints(
			"gradeSplit",
			"Of the tiered robots, percent: Freelance, Mercenary, Commando, Assassin, Elite",
			PLUGIN_TIERS.gradeSplit,
			0,
			100,
			{ help: "Adds up to 100." }
		),
		numbers(
			"scale",
			"Size by tier, Civilian to Elite",
			PLUGIN_TIERS.scale,
			0.5,
			3
		),
		numbers(
			"health",
			"Health by tier, Civilian to Elite",
			PLUGIN_TIERS.health,
			0.1,
			10
		),
		decimal(
			"maxScale",
			"Largest size of a tiered robot",
			PLUGIN_TIERS.maxScale,
			1,
			3
		),
		decimal(
			"maxGiantScale",
			"Largest size of a tiered giant",
			PLUGIN_TIERS.maxGiantScale,
			1,
			3
		),
		decimal(
			"maxGiantHealth",
			"Most health a tier gives a giant",
			PLUGIN_TIERS.maxGiantHealth,
			1,
			10
		),
		ints(
			"xp",
			"XP for a tiered robot, Civilian to Elite",
			PLUGIN_TIERS.xp,
			0,
			XP_MAX,
			{ unit: "xp" }
		),
		ints(
			"dropChance",
			"Token drop chance by tier, Civilian to Elite",
			PLUGIN_TIERS.dropChance,
			0,
			100,
			{
				unit: "%",
			}
		),
	],
	group: "plugin",
	id: "robotTiers",
	label: "Robot tiers",
	plugin: true,
	public: true,
};

export const PLUGIN_SECTION: TunableSection = {
	fields: [
		bool("extractionEnabled", "Expeditions: extraction", true),
		int(
			"extractionEvery",
			"Cleared waves between two extraction Teleporters",
			3,
			1,
			50
		),
		int("extractionWindow", "Seconds a Teleporter stays open", 60, 15, 300, {
			unit: "seconds",
		}),
		int(
			"extractionSeconds",
			"Seconds a merc stands on it to extract",
			6,
			1,
			30,
			{ unit: "seconds" }
		),
		int("afkMinutes", "AFK tolerance", 3, 1, 60, {
			help: "Minutes before an idle merc is moved out (TF2's mp_idlemaxtime; 3 is its default).",
			unit: "minutes",
		}),
		int("afkMinutesExpeditions", "AFK tolerance in Expeditions", 3, 1, 60, {
			unit: "minutes",
		}),
		bool("advertsEnabled", "Chat adverts", true),
		int("advertsInterval", "Seconds between chat adverts", 300, 60, 3600, {
			unit: "seconds",
		}),
		bool(
			"advertsAlchemy",
			"The host-your-own-server line in the adverts",
			true
		),
		texts(
			"advertLines",
			"Advert lines",
			PLUGIN_ADVERT_LINES,
			255,
			1,
			32,
			"{alchemy} and {portal} are the links; {value} and {reset} are chat colours."
		),
		bool("chatTitles", "Renown titles and name paint in chat", true),
		bool("weaponMastery", "Weapon mastery counting", true),
	],
	group: "plugin",
	id: "plugin",
	label: "Game server rules",
	plugin: true,
	public: false,
};
