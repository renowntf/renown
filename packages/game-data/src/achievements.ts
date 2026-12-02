// Achievements: lasting feats, each one a coin that is struck again in a
// better metal as you go further. The four metals are the grades of TF2's
// own campaign coins: Gravel, Bronze, Silver and Australium.
//
// Every achievement reads a number Renown already keeps: a career stat, or a
// count from the Collector's Book. Nothing here needs new game events.

import type { StatKey } from "./index";

export type AchievementTierId = "gravel" | "bronze" | "silver" | "australium";

export interface AchievementTierDefinition {
	id: AchievementTierId;
	label: string;
	/** XP paid the moment the coin is struck in this metal. */
	xp: number;
}

export const ACHIEVEMENT_TIERS: readonly AchievementTierDefinition[] = [
	{ id: "gravel", label: "Gravel", xp: 100 },
	{ id: "bronze", label: "Bronze", xp: 250 },
	{ id: "silver", label: "Silver", xp: 500 },
	{ id: "australium", label: "Australium", xp: 1000 },
];

export type AchievementCategoryId = "wrecking" | "team" | "runs" | "collecting";

export const ACHIEVEMENT_CATEGORIES: readonly {
	blurb: string;
	id: AchievementCategoryId;
	label: string;
}[] = [
	{
		blurb: "Every robot, giant, Tank and Sentry Buster you put down.",
		id: "wrecking",
		label: "Robot wrecking",
	},
	{
		blurb: "Heals, revives, buildings and the hits you take for the team.",
		id: "team",
		label: "Team play",
	},
	{
		blurb: "Missions cleared, waves held, credits banked, runs survived.",
		id: "runs",
		label: "Missions and runs",
	},
	{
		blurb: "What you have filled in the Collector's Book.",
		id: "collecting",
		label: "Collecting",
	},
];

/** Where an achievement reads its number. */
export type AchievementSource =
	| { kind: "stat"; stat: StatKey; scale?: number }
	| { kind: "career-level" }
	| { kind: "missions-cleared" }
	| { kind: "map-stamps" }
	| { kind: "medals" }
	| { kind: "robots-logged" }
	| { kind: "spells" };

/** The picture in the middle of the coin. */
export type AchievementEmblem =
	| { kind: "robot"; icon: string }
	| { kind: "art"; src: string }
	| { kind: "mark"; mark: "book" | "clock" | "stamp" };

export interface AchievementDefinition {
	category: AchievementCategoryId;
	emblem: AchievementEmblem;
	/** The four goals, Gravel to Australium, in the source's own unit. */
	goals: readonly [number, number, number, number];
	id: string;
	name: string;
	/** The task when the goal is 1, where {n} would read badly. */
	once?: string;
	/** What to do, with {n} for the goal: "Destroy {n} robots". */
	task: string;
	/** The unit after a number: "robots". */
	unit: string;
	source: AchievementSource;
	/** The title the Australium coin also pays, shown under your name. */
	title: string;
}

const robot = (icon: string): AchievementEmblem => ({ icon, kind: "robot" });
const art = (src: string): AchievementEmblem => ({ kind: "art", src });
const stat = (key: StatKey, scale?: number): AchievementSource => ({
	kind: "stat",
	scale,
	stat: key,
});

export const ACHIEVEMENTS: readonly AchievementDefinition[] = [
	// ---------- Robot wrecking ----------
	{
		category: "wrecking",
		emblem: robot("soldier"),
		goals: [100, 1000, 5000, 25_000],
		id: "scrap-merchant",
		name: "Scrap Merchant",
		source: stat("robotsKilled"),
		task: "Destroy {n} robots",
		title: "Scrap Baron",
		unit: "robots",
	},
	{
		category: "wrecking",
		emblem: robot("heavy_giant"),
		goals: [10, 100, 500, 2000],
		id: "giant-slayer",
		name: "Giant Slayer",
		source: stat("giantsKilled"),
		task: "Destroy {n} giant robots",
		title: "Giant Slayer",
		unit: "giants",
	},
	{
		category: "wrecking",
		emblem: robot("tank"),
		goals: [5, 50, 200, 1000],
		id: "tank-buster",
		name: "Tank Buster",
		source: stat("tanksDestroyed"),
		task: "Destroy {n} Tanks",
		title: "Tank Buster",
		unit: "Tanks",
	},
	{
		category: "wrecking",
		emblem: robot("sentry_buster"),
		goals: [5, 50, 200, 1000],
		id: "buster-control",
		name: "Buster Control",
		source: stat("sentryBustersDestroyed"),
		task: "Destroy {n} Sentry Busters before they blow",
		title: "Bomb Disposal",
		unit: "Sentry Busters",
	},
	{
		category: "wrecking",
		emblem: robot("demo_bomber"),
		goals: [50_000, 500_000, 2_500_000, 10_000_000],
		id: "boss-breaker",
		name: "Boss Breaker",
		source: stat("bossDamage"),
		task: "Deal {n} damage to bosses and Tanks",
		title: "Kingmaker",
		unit: "boss damage",
	},
	{
		category: "wrecking",
		emblem: robot("heavy_steelfist"),
		goals: [100_000, 1_000_000, 10_000_000, 50_000_000],
		id: "heavy-hitter",
		name: "Heavy Hitter",
		source: stat("damage"),
		task: "Deal {n} damage to robots",
		title: "Heavy Hitter",
		unit: "damage",
	},
	{
		category: "wrecking",
		emblem: robot("sniper"),
		goals: [25, 250, 1000, 5000],
		id: "clean-sightlines",
		name: "Clean Sightlines",
		source: stat("headshots"),
		task: "Land {n} headshots on robots",
		title: "Sightline Keeper",
		unit: "headshots",
	},
	{
		category: "wrecking",
		emblem: robot("spy"),
		goals: [25, 250, 1000, 5000],
		id: "backstab-bulletin",
		name: "Backstab Bulletin",
		source: stat("backstabs"),
		task: "Backstab {n} robots",
		title: "Gray Mann's Nightmare",
		unit: "backstabs",
	},
	{
		category: "wrecking",
		emblem: robot("engineer"),
		goals: [10, 100, 500, 2000],
		id: "nest-breaker",
		name: "Nest Breaker",
		source: stat("buildingsDestroyed"),
		task: "Destroy {n} robot buildings",
		title: "Nest Breaker",
		unit: "buildings",
	},
	{
		category: "wrecking",
		emblem: robot("demo"),
		goals: [5, 50, 250, 1000],
		id: "hatch-guardian",
		name: "Hatch Guardian",
		source: stat("bombResets"),
		task: "Send the bomb back {n} times",
		title: "Hatch Guardian",
		unit: "bomb resets",
	},

	// ---------- Team play ----------
	{
		category: "team",
		emblem: robot("medic"),
		goals: [10_000, 100_000, 1_000_000, 5_000_000],
		id: "field-medic",
		name: "Field Medic",
		source: stat("healing"),
		task: "Heal {n} health",
		title: "Field Medic",
		unit: "healing",
	},
	{
		category: "team",
		emblem: robot("medic_uber"),
		goals: [5, 50, 250, 1000],
		id: "second-wind",
		name: "Second Wind",
		source: stat("revives"),
		task: "Revive {n} fallen mercs",
		title: "Second Wind",
		unit: "revives",
	},
	{
		category: "team",
		emblem: robot("soldier_buff"),
		goals: [100, 1000, 5000, 25_000],
		id: "team-player",
		name: "Team Player",
		source: stat("assists"),
		task: "Assist on {n} robot kills",
		title: "Team Player",
		unit: "assists",
	},
	{
		category: "team",
		emblem: art("/assets/tf2/class-engineer.png"),
		goals: [10, 100, 500, 2000],
		id: "engineer-shift",
		name: "Engineer Shift",
		source: stat("buildingsBuilt"),
		task: "Build {n} sentries, dispensers and teleporters",
		title: "Site Foreman",
		unit: "buildings",
	},
	{
		category: "team",
		emblem: robot("scout_stun_armored"),
		goals: [50_000, 500_000, 5_000_000, 25_000_000],
		id: "rough-day",
		name: "Rough Day",
		source: stat("damageTaken"),
		task: "Take {n} damage and keep standing",
		title: "Iron Lung",
		unit: "damage taken",
	},

	// ---------- Missions and runs ----------
	{
		category: "runs",
		emblem: robot("soldier_major_crits"),
		goals: [1, 10, 50, 250],
		id: "mission-accomplished",
		name: "Mission Accomplished",
		source: stat("missionsCompleted"),
		once: "Clear a mission",
		task: "Clear {n} missions",
		title: "Decorated Veteran",
		unit: "clears",
	},
	{
		category: "runs",
		emblem: robot("soldier_barrage"),
		goals: [10, 100, 500, 2500],
		id: "wave-sweep",
		name: "Wave Sweep",
		source: stat("wavesCleared"),
		task: "Clear {n} waves",
		title: "Wave Breaker",
		unit: "waves",
	},
	{
		category: "runs",
		emblem: art("/assets/tf2/mvm-credits-large.png"),
		goals: [10_000, 100_000, 1_000_000, 5_000_000],
		id: "credit-runner",
		name: "Credit Runner",
		source: stat("creditsCollected"),
		task: "Pick up {n} credits",
		title: "Payroll",
		unit: "credits",
	},
	{
		category: "runs",
		emblem: robot("special_blimp"),
		goals: [10, 20, 35, 50],
		id: "deep-diver",
		name: "Deep Diver",
		source: stat("bestWave"),
		task: "Reach wave {n} in one Expedition",
		title: "Deep Diver",
		unit: "best wave",
	},
	{
		category: "runs",
		emblem: robot("scout_giant_fast"),
		goals: [1, 10, 50, 200],
		id: "get-out-alive",
		name: "Get Out Alive",
		source: stat("extractions"),
		once: "Extract from an Expedition once",
		task: "Extract {n} times from an Expedition",
		title: "Escape Artist",
		unit: "extractions",
	},
	{
		category: "runs",
		emblem: art("/assets/tf2/australium-bar.png"),
		goals: [1000, 10_000, 100_000, 500_000],
		id: "haul-of-fame",
		name: "Haul of Fame",
		source: stat("haulBanked"),
		task: "Bank {n} XP from Expedition hauls",
		title: "Haul of Famer",
		unit: "XP banked",
	},
	{
		category: "runs",
		emblem: art("/assets/tf2/duck-journal.png"),
		goals: [10, 100, 500, 2000],
		id: "duck-hunter",
		name: "Duck Hunter",
		source: stat("ducksEarned"),
		task: "Earn {n} ducks from fast clears",
		title: "Duck Hunter",
		unit: "ducks",
	},
	{
		category: "runs",
		emblem: { kind: "mark", mark: "clock" },
		goals: [1, 10, 100, 500],
		id: "shift-worker",
		name: "Shift Worker",
		source: stat("timePlayedSeconds", 3600),
		once: "Play for an hour",
		task: "Play {n} hours",
		title: "Lifer",
		unit: "hours",
	},
	{
		category: "runs",
		emblem: robot("soldier_sergeant_crits"),
		goals: [10, 25, 75, 150],
		id: "career-merc",
		name: "Career Merc",
		source: { kind: "career-level" },
		task: "Reach career level {n}",
		title: "Career Merc",
		unit: "career level",
	},

	// ---------- Collecting ----------
	{
		category: "collecting",
		emblem: robot("sniper_sydneysleeper"),
		goals: [10, 30, 55, 78],
		id: "robot-spotter",
		name: "Robot Spotter",
		source: { kind: "robots-logged" },
		task: "Log {n} robots in the Collector's Book",
		title: "Robot Spotter",
		unit: "robots logged",
	},
	{
		category: "collecting",
		emblem: { kind: "mark", mark: "book" },
		goals: [3, 10, 20, 29],
		id: "tour-of-duty",
		name: "Tour of Duty",
		source: { kind: "missions-cleared" },
		task: "Clear {n} different Mann Co. missions",
		title: "Tour Veteran",
		unit: "missions",
	},
	{
		category: "collecting",
		emblem: { kind: "mark", mark: "stamp" },
		goals: [1, 3, 5, 7],
		id: "stamp-collector",
		name: "Stamp Collector",
		source: { kind: "map-stamps" },
		once: "Earn a Mann Co. map stamp",
		task: "Earn {n} Mann Co. map stamps",
		title: "Philatelist",
		unit: "stamps",
	},
	{
		category: "collecting",
		emblem: art("/assets/tf2/spellbook.png"),
		goals: [1, 3, 6, 8],
		id: "spellbound",
		name: "Spellbound",
		source: { kind: "spells" },
		once: "Find a spell token",
		task: "Find {n} spell tokens",
		title: "Spellbound",
		unit: "spells",
	},
	{
		category: "collecting",
		emblem: robot("demo_bomber"),
		goals: [1, 5, 10, 18],
		id: "decorated",
		name: "Decorated",
		source: { kind: "medals" },
		once: "Earn a season medal",
		task: "Earn {n} season medals",
		title: "Medal Rack",
		unit: "medals",
	},
];

/** Where one achievement stands for one player. */
export interface AchievementState {
	definition: AchievementDefinition;
	/** The next goal, or null once the Australium coin is struck. */
	next: number | null;
	/** -1 before Gravel, then 0 to 3 for the metal reached. */
	tier: number;
	value: number;
}

export function achievementState(
	definition: AchievementDefinition,
	value: number
): AchievementState {
	const clean = Math.max(0, Math.floor(value));
	let tier = -1;
	for (const [index, goal] of definition.goals.entries()) {
		if (clean >= goal) {
			tier = index;
		}
	}
	return {
		definition,
		next:
			tier >= definition.goals.length - 1
				? null
				: (definition.goals[tier + 1] ?? null),
		tier,
		value: clean,
	};
}

/** The task with its goal filled in: "Destroy 1,000 robots". */
export function achievementTask(
	definition: AchievementDefinition,
	goal: number
): string {
	if (goal === 1 && definition.once) {
		return definition.once;
	}
	return definition.task.replace("{n}", goal.toLocaleString("en-US"));
}

/** Coins there are to strike in total: four per achievement. */
export const ACHIEVEMENT_COIN_COUNT =
	ACHIEVEMENTS.length * ACHIEVEMENT_TIERS.length;
