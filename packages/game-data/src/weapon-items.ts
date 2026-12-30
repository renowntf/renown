// The items that help instead of kill (shields, boots, lunchboxes, jars,
// watches, sappers, wrenches): their five mastery steps, each on what the
// item is for. The plugin counts every one of these from a game event or a
// condition forward (renown/weapons_jobs.inc). Keep the ids in step with the
// item table there (tools/weapon-defindexes.ts writes it).

import { groupThousands } from "./lib/numbers";
import type { WeaponCounter } from "./weapon-counters";

export interface WeaponStep {
	counter: WeaponCounter;
	goal: number;
	/** What to do, read as a contract: "Destroy 250 robots with it". */
	task: string;
}

/** A counter, its goal and the task; "{n}" in the task is the goal. */
type StepRow = readonly [WeaponCounter, number, string];
type StepRows = readonly [StepRow, StepRow, StepRow, StepRow, StepRow];

const SENTRY = "Destroy {n} robots with your sentry gun";
const REPAIR = "Repair {n} health on buildings";
const BUILD = "Put up {n} buildings during waves";

/** Five steps that cover robots with something. */
function coverSteps(task: string): StepRows {
	return [
		["covered", 40, task],
		["covered", 150, task],
		["covered", 500, task],
		["covered", 1500, task],
		["covered", 4000, task],
	];
}

// A sapper reaches a group of robots at once, and faster than a jar does.
const SAP = "Sap {n} robots";
const SAPPER: StepRows = [
	["covered", 100, SAP],
	["covered", 350, SAP],
	["covered", 800, SAP],
	["covered", 1800, SAP],
	["covered", 4000, SAP],
];

const SHIELD: StepRows = [
	["uses", 100, "Charge {n} times with it"],
	["boosted", 60, "Destroy {n} robots with a charge"],
	["uses", 500, "Charge {n} times with it"],
	["boosted", 250, "Destroy {n} robots with a charge"],
	["boosted", 750, "Destroy {n} robots with a charge"],
];

const JUMP_BOOTS: StepRows = [
	["uses", 150, "Rocket jump {n} times wearing them"],
	["boosted", 30, "Destroy {n} robots while rocket jumping"],
	["uses", 900, "Rocket jump {n} times wearing them"],
	["boosted", 300, "Destroy {n} robots while rocket jumping"],
	["uses", 3000, "Rocket jump {n} times wearing them"],
];

const WATCH: StepRows = [
	["uses", 60, "Cloak {n} times"],
	["boosted", 75, "Destroy {n} robots within 5 seconds of uncloaking"],
	["uses", 400, "Cloak {n} times"],
	["boosted", 300, "Destroy {n} robots within 5 seconds of uncloaking"],
	["boosted", 1000, "Destroy {n} robots within 5 seconds of uncloaking"],
];

const WRENCH: StepRows = [
	["sentryKills", 200, SENTRY],
	["repaired", 8000, REPAIR],
	["sentryKills", 1200, SENTRY],
	["repaired", 75_000, REPAIR],
	["sentryKills", 5000, SENTRY],
];

function foodSteps(eat: string): StepRows {
	return [
		["uses", 20, eat],
		["healing", 5000, "Heal {n} health with it, yours or a teammate's"],
		["uses", 75, eat],
		["healing", 25_000, "Heal {n} health with it, yours or a teammate's"],
		["uses", 400, eat],
	];
}

const ITEM_ROWS: Readonly<Record<string, StepRows>> = {
	// Scout
	"bonk-atomic-punch": [
		["uses", 30, "Drink {n} cans of Bonk!"],
		["blocked", 15_000, "Dodge {n} damage while Bonked"],
		["uses", 200, "Drink {n} cans of Bonk!"],
		["blocked", 150_000, "Dodge {n} damage while Bonked"],
		["blocked", 400_000, "Dodge {n} damage while Bonked"],
	],
	"crit-a-cola": [
		["uses", 30, "Drink {n} cans of Crit-a-Cola"],
		["boosted", 150, "Destroy {n} robots with the mini-crits from a can"],
		["uses", 300, "Drink {n} cans of Crit-a-Cola"],
		["boosted", 900, "Destroy {n} robots with the mini-crits from a can"],
		["boosted", 2000, "Destroy {n} robots with the mini-crits from a can"],
	],
	"mad-milk": coverSteps("Cover {n} robots in Mad Milk"),
	// Soldier
	"base-jumper": [
		["uses", 250, "Open the parachute {n} times"],
		["boosted", 400, "Destroy {n} robots while parachuting"],
		["uses", 1500, "Open the parachute {n} times"],
		["boosted", 1500, "Destroy {n} robots while parachuting"],
		["boosted", 3000, "Destroy {n} robots while parachuting"],
	],
	gunboats: JUMP_BOOTS,
	mantreads: JUMP_BOOTS,
	"rocket-jumper": [
		["uses", 75, "Rocket jump {n} times with it"],
		["boosted", 30, "Destroy {n} robots while rocket jumping"],
		["uses", 600, "Rocket jump {n} times with it"],
		["boosted", 225, "Destroy {n} robots while rocket jumping"],
		["boosted", 600, "Destroy {n} robots while rocket jumping"],
	],
	// Pyro
	"gas-passer": [
		["covered", 50, "Set {n} gassed robots on fire"],
		["covered", 150, "Set {n} gassed robots on fire"],
		["covered", 400, "Set {n} gassed robots on fire"],
		["covered", 1000, "Set {n} gassed robots on fire"],
		["covered", 3000, "Set {n} gassed robots on fire"],
	],
	"thermal-thruster": [
		["uses", 100, "Launch {n} times"],
		["boosted", 30, "Destroy {n} robots while in flight"],
		["uses", 750, "Launch {n} times"],
		["boosted", 200, "Destroy {n} robots while in flight"],
		["uses", 3000, "Launch {n} times"],
	],
	// Demoman
	"ali-babas-wee-booties": [
		["uses", 75, "Charge {n} times wearing them"],
		["boosted", 50, "Destroy {n} robots with a charge"],
		["uses", 400, "Charge {n} times wearing them"],
		["boosted", 200, "Destroy {n} robots with a charge"],
		["boosted", 500, "Destroy {n} robots with a charge"],
	],
	"chargin-targe": SHIELD,
	"splendid-screen": SHIELD,
	"sticky-jumper": [
		["uses", 75, "Sticky jump {n} times with it"],
		["boosted", 15, "Destroy {n} robots while sticky jumping"],
		["uses", 600, "Sticky jump {n} times with it"],
		["boosted", 120, "Destroy {n} robots while sticky jumping"],
		["uses", 2000, "Sticky jump {n} times with it"],
	],
	"tide-turner": SHIELD,
	// Heavy
	"buffalo-steak-sandvich": [
		["uses", 20, "Eat {n} steaks"],
		["boosted", 150, "Destroy {n} robots with the mini-crits from a steak"],
		["uses", 75, "Eat {n} steaks"],
		["boosted", 600, "Destroy {n} robots with the mini-crits from a steak"],
		["boosted", 1500, "Destroy {n} robots with the mini-crits from a steak"],
	],
	"dalokohs-bar": [
		["uses", 20, "Eat {n} bars"],
		["uses", 75, "Eat {n} bars"],
		["healing", 7500, "Heal {n} health with it, yours or a teammate's"],
		["uses", 250, "Eat {n} bars"],
		["uses", 600, "Eat {n} bars"],
	],
	sandvich: foodSteps("Eat {n} Sandviches"),
	"second-banana": foodSteps("Eat {n} bananas"),
	// Engineer
	"construction-pda": [
		["uses", 40, BUILD],
		["sentryKills", 600, SENTRY],
		["uses", 250, BUILD],
		["sentryKills", 2500, SENTRY],
		["sentryKills", 5000, SENTRY],
	],
	"eureka-effect": [
		["sentryKills", 200, SENTRY],
		["repaired", 8000, REPAIR],
		["sentryKills", 1200, SENTRY],
		["repaired", 40_000, REPAIR],
		["sentryKills", 5000, SENTRY],
	],
	gunslinger: [
		["sentryKills", 150, "Destroy {n} robots with your mini-sentries"],
		["sentryKills", 600, "Destroy {n} robots with your mini-sentries"],
		["kills", 75, "Destroy {n} robots with your bare metal hand"],
		["sentryKills", 2000, "Destroy {n} robots with your mini-sentries"],
		["sentryKills", 5000, "Destroy {n} robots with your mini-sentries"],
	],
	jag: [
		["sentryKills", 200, SENTRY],
		["uses", 100, BUILD],
		["sentryKills", 1200, SENTRY],
		["uses", 400, BUILD],
		["sentryKills", 5000, SENTRY],
	],
	"short-circuit": [
		["kills", 25, "Destroy {n} robots with it"],
		["kills", 100, "Destroy {n} robots with it"],
		["giants", 5, "Destroy {n} giant robots with it"],
		["kills", 250, "Destroy {n} robots with it"],
		["kills", 500, "Destroy {n} robots with it"],
	],
	"southern-hospitality": WRENCH,
	wrangler: [
		["sentryKills", 50, "Destroy {n} robots with a wrangled sentry gun"],
		["sentryKills", 250, "Destroy {n} robots with a wrangled sentry gun"],
		["sentryKills", 750, "Destroy {n} robots with a wrangled sentry gun"],
		["sentryKills", 1500, "Destroy {n} robots with a wrangled sentry gun"],
		["sentryKills", 3000, "Destroy {n} robots with a wrangled sentry gun"],
	],
	wrench: WRENCH,
	// Sniper
	"cozy-camper": [
		["healing", 1500, "Regain {n} health while wearing it"],
		["healing", 5000, "Regain {n} health while wearing it"],
		["healing", 10_000, "Regain {n} health while wearing it"],
		["healing", 30_000, "Regain {n} health while wearing it"],
		["healing", 80_000, "Regain {n} health while wearing it"],
	],
	"darwins-danger-shield": [
		["blocked", 750, "Block {n} fire damage with it"],
		["blocked", 3000, "Block {n} fire damage with it"],
		["blocked", 9000, "Block {n} fire damage with it"],
		["blocked", 24_000, "Block {n} fire damage with it"],
		["blocked", 40_000, "Block {n} fire damage with it"],
	],
	jarate: coverSteps("Cover {n} robots in Jarate"),
	razorback: [
		["saves", 3, "Stop {n} backstabs with it"],
		["saves", 10, "Stop {n} backstabs with it"],
		["saves", 25, "Stop {n} backstabs with it"],
		["saves", 50, "Stop {n} backstabs with it"],
		["saves", 100, "Stop {n} backstabs with it"],
	],
	// Spy
	"cloak-and-dagger": WATCH,
	"dead-ringer": [
		["saves", 5, "Cheat death {n} times"],
		["blocked", 5000, "Take {n} less damage with it"],
		["saves", 50, "Cheat death {n} times"],
		["blocked", 50_000, "Take {n} less damage with it"],
		["saves", 250, "Cheat death {n} times"],
	],
	"invis-watch": WATCH,
	"red-tape-recorder": SAPPER,
	sapper: SAPPER,
};

/** The five steps of an item that helps instead of kills, by weapon id. */
export const ITEM_STEPS: ReadonlyMap<string, readonly WeaponStep[]> = new Map(
	Object.entries(ITEM_ROWS).map(([id, rows]) => [
		id,
		rows.map(([counter, goal, task]) => ({
			counter,
			goal,
			task: task.replace("{n}", groupThousands(goal)),
		})),
	])
);
