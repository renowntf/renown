// The progression sections of the admin tunables: class and weapon mastery,
// levels, achievements, the Collector level and robot bounties. Each default
// is the constant the rules already use, so with no overrides nothing
// changes. Listed in order in tunables-sections.ts.

import { ACHIEVEMENT_TIERS } from "./achievements";
import { MASTERY_RANKS } from "./class-mastery";
import { COLLECTOR_MAX_LEVEL, COLLECTOR_POINTS } from "./collector-level";
import { LEVEL_DEFAULTS } from "./levels";
import {
	bool,
	idMap,
	int,
	ints,
	numbers,
	texts,
	XP_MAX,
	xp,
} from "./lib/tunable-fields";
import type { TunableSection } from "./tunables-fields";
import {
	QUARTERMASTER_XP,
	WEAPON_MILESTONES,
	WEAPON_RANKS,
	WEAPONS,
} from "./weapon-mastery";

/** Collector levels: 10 points at level 1, 2 more each level
 * (collectorLevelCost in collector-level.ts). */
const COLLECTOR_COST_BASE = 10;
const COLLECTOR_COST_STEP = 2;

const WEAPON_IDS: readonly string[] = WEAPONS.map((weapon) => weapon.id);

export const CLASS_MASTERY_SECTION: TunableSection = {
	fields: [
		ints(
			"rankXp",
			"XP per rank, I to V",
			MASTERY_RANKS.map((rank) => rank.xp),
			0,
			XP_MAX,
			{ unit: "xp" }
		),
		xp("grandXp", "XP for Grand Mercenary (all nine Masters)", 0),
	],
	group: "progression",
	id: "classMastery",
	label: "Class mastery",
	plugin: false,
	public: true,
};

export const WEAPON_MASTERY_SECTION: TunableSection = {
	fields: [
		ints(
			"rankXp",
			"XP per weapon rank, I to V",
			WEAPON_RANKS.map((rank) => rank.xp),
			0,
			XP_MAX,
			{ unit: "xp" }
		),
		xp("quartermasterXp", "XP for a class Quartermaster", QUARTERMASTER_XP),
		ints(
			"milestoneXp",
			"XP per arsenal milestone",
			WEAPON_MILESTONES.map((milestone) => milestone.xp),
			0,
			XP_MAX,
			{
				help: `At ${WEAPON_MILESTONES.map((milestone) => milestone.count).join(", ")} weapons mastered. The counts stay: each is a held rank.`,
				unit: "xp",
			}
		),
		texts(
			"milestoneTitles",
			"Arsenal milestone titles",
			WEAPON_MILESTONES.map((milestone) => milestone.title),
			48,
			WEAPON_MILESTONES.length,
			WEAPON_MILESTONES.length
		),
		idMap({
			help: "Per weapon id, the five step goals in place of the built-in ones. A weapon not listed keeps its own.",
			item: "intList",
			key: "stepGoals",
			keys: WEAPON_IDS,
			label: "Step goals per weapon",
			listLength: WEAPON_RANKS.length,
			max: 10_000_000,
			min: 1,
		}),
	],
	group: "progression",
	id: "weaponMastery",
	label: "Weapon mastery",
	plugin: false,
	public: true,
};

export const LEVELS_SECTION: TunableSection = {
	fields: [
		int(
			"classMaxLevel",
			"Top class level",
			LEVEL_DEFAULTS.classMaxLevel,
			2,
			200
		),
		ints(
			"classStepLevels",
			"Last level of the first and second XP band",
			LEVEL_DEFAULTS.classStepLevels,
			1,
			200,
			{
				help: "A class level up to the first costs the first step, up to the second the second, after that the third.",
			}
		),
		ints(
			"classStepXp",
			"XP per class level, by band",
			LEVEL_DEFAULTS.classStepXp,
			1,
			XP_MAX,
			{ unit: "xp" }
		),
		ints(
			"classMilestones",
			"Class levels that pay: banner, title, title",
			LEVEL_DEFAULTS.classMilestones,
			1,
			200
		),
		ints(
			"classMilestoneShards",
			"Spell shards per class milestone",
			LEVEL_DEFAULTS.classMilestoneShards,
			0,
			10_000,
			{
				unit: "shards",
			}
		),
		int(
			"weaponMaxLevel",
			"Top weapon level",
			LEVEL_DEFAULTS.weaponMaxLevel,
			2,
			100
		),
		int(
			"weaponStepXp",
			"XP for weapon level 1 to 2",
			LEVEL_DEFAULTS.weaponStepXp,
			1,
			XP_MAX,
			{ unit: "xp" }
		),
		int(
			"weaponStepGrowth",
			"More XP each next weapon level",
			LEVEL_DEFAULTS.weaponStepGrowth,
			0,
			100,
			{ unit: "%" }
		),
		numbers(
			"weaponXpPer",
			"Weapon XP per count",
			LEVEL_DEFAULTS.weaponXpPer,
			0,
			1000,
			"In this order: kills, giants, crits, headshots, backstabs, busters, tank damage, worn, worn giants, healing, charges, clears, allies buffed, uses, robots covered, saves, damage blocked, kills while active, sentry kills, repairs."
		),
		ints(
			"weaponRings",
			"Weapon levels that give a badge ring",
			LEVEL_DEFAULTS.weaponRings,
			1,
			100
		),
		int(
			"weaponTopBars",
			"Australium bars for the top weapon level",
			LEVEL_DEFAULTS.weaponTopBars,
			0,
			900,
			{ unit: "bars" }
		),
		int(
			"prestigeShards",
			"Spell shards per career prestige",
			LEVEL_DEFAULTS.prestigeShards,
			0,
			10_000,
			{ unit: "shards" }
		),
		int(
			"starXp",
			"Season XP past level 100 per season star",
			LEVEL_DEFAULTS.starXp,
			1,
			1_000_000,
			{ unit: "xp" }
		),
		int(
			"starBars",
			"Australium bars per season star",
			LEVEL_DEFAULTS.starBars,
			0,
			100,
			{ unit: "bars" }
		),
		int(
			"starShards",
			"Spell shards per season star",
			LEVEL_DEFAULTS.starShards,
			0,
			10_000,
			{ unit: "shards" }
		),
		ints(
			"starTitleAt",
			"Stars that pay Overtime, Double Shift and Company Man",
			LEVEL_DEFAULTS.starTitleAt,
			1,
			1000
		),
	],
	group: "progression",
	id: "levels",
	label: "Prestige, season stars, class and weapon levels",
	plugin: false,
	public: true,
};

export const ACHIEVEMENTS_SECTION: TunableSection = {
	fields: [
		ints(
			"tierXp",
			"XP per coin metal: Gravel, Bronze, Silver, Australium",
			ACHIEVEMENT_TIERS.map((tier) => tier.xp),
			0,
			XP_MAX,
			{ unit: "xp" }
		),
	],
	group: "progression",
	id: "achievements",
	label: "Achievements",
	plugin: false,
	public: true,
};

export const COLLECTOR_LEVEL_SECTION: TunableSection = {
	fields: [
		int("costBase", "Points for level 1 to 2", COLLECTOR_COST_BASE, 1, 10_000, {
			unit: "points",
		}),
		int(
			"costStep",
			"More points each level after",
			COLLECTOR_COST_STEP,
			0,
			1000,
			{ unit: "points" }
		),
		int("maxLevel", "Top Collector level", COLLECTOR_MAX_LEVEL, 2, 500),
		ints(
			"robotPoints",
			"Points per robot logged: robot, support, giant, tank, boss",
			[
				COLLECTOR_POINTS.robot.robot,
				COLLECTOR_POINTS.robot.support,
				COLLECTOR_POINTS.robot.giant,
				COLLECTOR_POINTS.robot.tank,
				COLLECTOR_POINTS.robot.boss,
			],
			0,
			10_000
		),
		int(
			"medalPoints",
			"Points per season medal",
			COLLECTOR_POINTS.medal,
			0,
			10_000
		),
		int(
			"gradePoints",
			"Points per season grade badge",
			COLLECTOR_POINTS.grade,
			0,
			10_000
		),
		int(
			"spellPoints",
			"Points per spell token found",
			COLLECTOR_POINTS.spell,
			0,
			10_000
		),
		int(
			"imprintPoints",
			"Points per weapon imprint",
			COLLECTOR_POINTS.imprint,
			0,
			10_000
		),
		int(
			"stampPoints",
			"Points per map stamp",
			COLLECTOR_POINTS.stamp,
			0,
			10_000
		),
		int(
			"stampCompletePoints",
			"Bonus points when every mission of a map is cleared",
			COLLECTOR_POINTS.stampComplete,
			0,
			10_000
		),
		ints(
			"tokenPoints",
			"Points per upgrade token: Freelance, Mercenary, Commando, Elite",
			COLLECTOR_POINTS.token,
			0,
			10_000
		),
	],
	group: "progression",
	id: "collectorLevel",
	label: "Collector level",
	plugin: false,
	public: true,
};

export const ROBOT_BOUNTIES_SECTION: TunableSection = {
	fields: [
		bool("enabled", "Robot bounties on game servers", true),
		xp("headlinerBossXp", "XP for a headliner boss bounty", 500),
		xp("headlinerXp", "XP for a headliner giant bounty", 300),
		xp("regularXp", "XP for a regular bounty", 200),
	],
	group: "progression",
	id: "robotBounties",
	label: "Robot bounties",
	plugin: false,
	public: true,
};
