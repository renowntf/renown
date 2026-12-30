// Class mastery: every class has a five-rank track of contracts, done while
// playing that class. The ranks go in order: a rank's contract counts only
// once every rank below it is done, and one game event finishes at most one
// rank. Each rank pays XP, and the last one is the final reward: Rank V
// makes you that class's Master and gives the "Pyro Master" title to wear.
// All nine Masters make you a Grand Mercenary.
//
// Every step is a normal contract: a game event, filters on its fields, a
// goal. They also filter on player_class, the class of the merc who did it,
// which the plugin has to add to the event before these can count.
//
// How the targets were chosen (#216): from what mercs do in an hour as the
// class, measured over 46 hours of live play. Ranks I to V ask for about 1,
// 3, 6, 12 and 24 more hours, each clearly more than the one before. A target
// that already asked for more stayed. Raise a target, never lower one: a game
// server may still hold more progress than the lower one. A rank done at an
// older target stays done.
//
// The three charged robot tiers have a track of the same shape, with the same
// ranks and XP (charge-mastery.ts). They are no classes, so they count for no
// Grand Mercenary.

import type { RobotChargeClass } from "./robot-charge";

export type MasteryClassId =
	| "scout"
	| "soldier"
	| "pyro"
	| "demoman"
	| "heavy"
	| "engineer"
	| "medic"
	| "sniper"
	| "spy";

/** The charged robot tiers, each with a mastery track of its own. */
export type ChargeMasteryId = Exclude<RobotChargeClass, "stock">;

/** Everything with a five-rank mastery track: a class or a charged tier. */
export type MasteryTrackId = ChargeMasteryId | MasteryClassId;

export interface MasteryRankDefinition {
	/** I to V. */
	numeral: string;
	/** The rank's title, after the class: "Pyro Veteran". */
	title: string;
	/** XP paid when the rank's contract is done. */
	xp: number;
}

export const MASTERY_RANKS: readonly MasteryRankDefinition[] = [
	{ numeral: "I", title: "Recruit", xp: 250 },
	{ numeral: "II", title: "Regular", xp: 500 },
	{ numeral: "III", title: "Veteran", xp: 750 },
	{ numeral: "IV", title: "Specialist", xp: 1000 },
	{ numeral: "V", title: "Master", xp: 2000 },
];

/** The title for mastering all nine classes. */
export const GRAND_MASTERY_TITLE = "Grand Mercenary";

/** The cosmetic id of a class's Master title, the track's final reward. */
export function masterTitleId(classId: string): string {
	return `title-${classId}-master`;
}

/** The cosmetic id of the Grand Mercenary title. */
export const GRAND_MASTERY_TITLE_ID = "title-grand-mercenary";

/** The cosmetic id of a class's Master nameplate, earned with the title. */
export function masterPlateId(classId: string): string {
	return `nameplate-${classId}-master`;
}

/** The cosmetic id of the Grand Mercenary nameplate. */
export const GRAND_MASTERY_PLATE_ID = "nameplate-grand-mercenary";

export interface MasteryStep {
	/** Field to add up instead of counting events, such as "amount". */
	amountField?: string;
	event: string;
	filters: Readonly<Record<string, string>>;
	goal: number;
	/** What to do, read as a contract: "Destroy 100 robots as Pyro". */
	task: string;
}

export interface MasteryTrackDefinition<
	Id extends MasteryTrackId = MasteryTrackId,
> {
	id: Id;
	label: string;
	/** A line about what mastering this class or tier is about. */
	pitch: string;
	/** The five ranks' contracts, in order. */
	steps: readonly [
		MasteryStep,
		MasteryStep,
		MasteryStep,
		MasteryStep,
		MasteryStep,
	];
}

/** One of the nine classes' tracks. */
export type ClassMasteryDefinition = MasteryTrackDefinition<MasteryClassId>;

const ROBOT = "renown_robot_destroyed";

// TF2's kill icon names in player_death's "weapon" field, for the stock
// weapon and its unlocks, so a Degreaser or a Natascha counts too. The plugin
// reads "a|b|c" as any of them.
const WEAPONS = {
	fire: "flamethrower|backburner|degreaser|phlogistinator|rainblower|ai_flamethrower|dragons_fury|dragons_fury_bonus",
	minigun:
		"minigun|natascha|brass_beast|tomislav|long_heatmaker|iron_curtain|player_penetration",
	rockets:
		"tf_projectile_rocket|rocketlauncher_directhit|blackbox|liberty_launcher|airstrike|quake_rl|dumpster_device|cow_mangler",
	stickybombs:
		"tf_projectile_pipe_remote|sticky_resistance|quickiebomb_launcher",
} as const;

function as(cls: MasteryClassId, filters: Record<string, string> = {}) {
	return { ...filters, player_class: cls };
}

function destroy(
	cls: MasteryClassId,
	label: string,
	goal: number
): MasteryStep {
	return {
		event: ROBOT,
		filters: as(cls),
		goal,
		task: `Destroy ${goal.toLocaleString("en-US")} robots as ${label}`,
	};
}

function giants(cls: MasteryClassId, label: string, goal: number): MasteryStep {
	return {
		event: ROBOT,
		filters: as(cls, { giant: "1" }),
		goal,
		task: `Destroy ${goal} giant robots as ${label}`,
	};
}

function clears(cls: MasteryClassId, label: string, goal: number): MasteryStep {
	return {
		event: "mvm_mission_complete",
		filters: as(cls),
		goal,
		task: `Clear ${goal} missions as ${label}`,
	};
}

export const CLASS_MASTERY: readonly ClassMasteryDefinition[] = [
	{
		id: "scout",
		label: "Scout",
		pitch: "Run the credits, catch the bomb, never stand still.",
		steps: [
			destroy("scout", "Scout", 750),
			{
				amountField: "currency",
				event: "mvm_pickup_currency",
				filters: as("scout"),
				goal: 25_000,
				task: "Pick up 25,000 credits as Scout",
			},
			giants("scout", "Scout", 250),
			{
				event: "mvm_kill_robot_delivering_bomb",
				filters: as("scout"),
				goal: 30,
				task: "Stop 30 bomb carriers as Scout",
			},
			clears("scout", "Scout", 15),
		],
	},
	{
		id: "soldier",
		label: "Soldier",
		pitch: "Rockets, banners, and a lot of shouting.",
		steps: [
			destroy("soldier", "Soldier", 750),
			{
				event: "player_death",
				filters: as("soldier", { weapon: WEAPONS.rockets }),
				goal: 1500,
				task: "Destroy 1,500 robots with rockets",
			},
			giants("soldier", "Soldier", 350),
			{
				// TF2's mvm_tank_destroyed_by_players names no player; the
				// plugin's robot event credits each merc who hit the Tank.
				event: ROBOT,
				filters: as("soldier", { robot: "tank" }),
				goal: 25,
				task: "Help destroy 25 Tanks as Soldier",
			},
			clears("soldier", "Soldier", 15),
		],
	},
	{
		id: "pyro",
		label: "Pyro",
		pitch: "Burn the line and blow the bomb back where it came from.",
		steps: [
			destroy("pyro", "Pyro", 750),
			{
				event: "player_death",
				filters: as("pyro", { weapon: WEAPONS.fire }),
				goal: 1750,
				task: "Destroy 1,750 robots with fire",
			},
			giants("pyro", "Pyro", 550),
			{
				event: "mvm_bomb_reset_by_player",
				filters: as("pyro"),
				goal: 30,
				task: "Send the bomb back 30 times as Pyro",
			},
			clears("pyro", "Pyro", 15),
		],
	},
	{
		id: "demoman",
		label: "Demoman",
		pitch: "Sticky traps on every gate.",
		steps: [
			destroy("demoman", "Demoman", 750),
			{
				event: "player_death",
				filters: as("demoman", { weapon: WEAPONS.stickybombs }),
				goal: 500,
				task: "Destroy 500 robots with stickybombs",
			},
			giants("demoman", "Demoman", 250),
			{
				// TF2's mvm_tank_destroyed_by_players names no player; the
				// plugin's robot event credits each merc who hit the Tank.
				event: ROBOT,
				filters: as("demoman", { robot: "tank" }),
				goal: 25,
				task: "Help destroy 25 Tanks as Demoman",
			},
			clears("demoman", "Demoman", 15),
		],
	},
	{
		id: "heavy",
		label: "Heavy",
		pitch: "Hold the front. Nothing gets past the minigun.",
		steps: [
			destroy("heavy", "Heavy", 750),
			{
				event: "player_death",
				filters: as("heavy", { weapon: WEAPONS.minigun }),
				goal: 1500,
				task: "Destroy 1,500 robots with the minigun",
			},
			giants("heavy", "Heavy", 550),
			{
				event: "mvm_kill_robot_delivering_bomb",
				filters: as("heavy"),
				goal: 300,
				task: "Stop 300 bomb carriers as Heavy",
			},
			clears("heavy", "Heavy", 15),
		],
	},
	{
		id: "engineer",
		label: "Engineer",
		pitch: "Build the nest the whole team stands behind.",
		steps: [
			{
				event: "player_builtobject",
				filters: as("engineer"),
				goal: 75,
				task: "Build 75 buildings as Engineer",
			},
			{
				event: "player_death",
				filters: as("engineer", { weapon: "obj_sentrygun3" }),
				goal: 750,
				task: "Destroy 750 robots with a level 3 sentry",
			},
			giants("engineer", "Engineer", 300),
			{
				// mvm_sentrybuster_detonate names the merc a Buster went for,
				// not one who lived through it, so the task is to stop it.
				event: ROBOT,
				filters: as("engineer", { robot: "sentry-buster" }),
				goal: 60,
				task: "Help destroy 60 Sentry Busters as Engineer",
			},
			clears("engineer", "Engineer", 15),
		],
	},
	{
		id: "medic",
		label: "Medic",
		pitch: "Keep them standing, bring them back.",
		steps: [
			{
				amountField: "amount",
				event: "player_healed",
				filters: as("medic"),
				goal: 50_000,
				task: "Heal 50,000 health as Medic",
			},
			{
				event: "revive_player_complete",
				filters: as("medic"),
				goal: 20,
				task: "Revive 20 fallen mercs",
			},
			giants("medic", "Medic", 150),
			{
				amountField: "amount",
				event: "player_healed",
				filters: as("medic"),
				goal: 300_000,
				task: "Heal 300,000 health as Medic",
			},
			clears("medic", "Medic", 15),
		],
	},
	{
		id: "sniper",
		label: "Sniper",
		pitch: "Pick off the Medics before the giants ever get close.",
		steps: [
			destroy("sniper", "Sniper", 500),
			{
				event: "player_death",
				// 51 is a headshot with the Hitman's Heatmaker.
				filters: as("sniper", { customkill: "1|51" }),
				goal: 450,
				task: "Land 450 headshots",
			},
			giants("sniper", "Sniper", 120),
			{
				event: ROBOT,
				filters: as("sniper", { robot: "sentry-buster" }),
				goal: 40,
				task: "Destroy 40 Sentry Busters before they blow",
			},
			clears("sniper", "Sniper", 15),
		],
	},
	{
		id: "spy",
		label: "Spy",
		pitch: "Sap, stab, and slip out before anyone notices.",
		steps: [
			destroy("spy", "Spy", 750),
			{
				event: "player_death",
				filters: as("spy", { customkill: "2" }),
				goal: 1250,
				task: "Backstab 1,250 robots",
			},
			giants("spy", "Spy", 120),
			{
				event: "object_destroyed",
				filters: as("spy"),
				goal: 50,
				task: "Destroy 50 robot buildings as Spy",
			},
			clears("spy", "Spy", 15),
		],
	},
];

/** One rank's contract for one player: done, and how far along. */
export interface MasteryStepState {
	done: boolean;
	progress: number;
}

/** Where one player stands on one track. Ranks go in order; a merc who
 * did a higher rank before the rules said so keeps it, so a rank above an
 * open one can still read as done. */
export interface ClassMasteryProgress {
	/** Progress on the lowest rank not done yet, the one that counts. */
	progress: number;
	/** Ranks done, 0 to 5. */
	rank: number;
	/** Each rank's own contract, Rank I first. Missing on older answers. */
	steps?: readonly MasteryStepState[];
}

export type ClassMasterySnapshot = Readonly<
	Partial<Record<MasteryTrackId, ClassMasteryProgress>>
>;

/** The full title of a rank on a track: "Pyro Master". */
export function masteryTitle(
	definition: MasteryTrackDefinition,
	rank: number
): string | null {
	const entry = MASTERY_RANKS[rank - 1];
	return entry ? `${definition.label} ${entry.title}` : null;
}

/** Each rank's contract as a contract id, so the server can store progress. */
export function masteryContractId(
	classId: MasteryTrackId,
	rank: number
): string {
	return `class-mastery-${classId}-${rank}`;
}
