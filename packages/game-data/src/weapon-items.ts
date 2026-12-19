// The items that help instead of kill (shields, boots, lunchboxes, jars,
// watches, sappers, wrenches): their five mastery steps, each on what the
// item is for. The plugin counts every one of these from a game event or a
// condition forward (renown/weapons_jobs_events.inc). The plugin keeps its own
// list of these items by definition index (GetRenownWeaponJobs in
// renown/weapons_jobs.inc); tests/weapon-plugin.test.ts checks the two agree.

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

/** Five steps that cover robots with something, or sap them. */
function coverSteps(task: string): StepRows {
	return [
		["covered", 25, task],
		["covered", 150, task],
		["covered", 500, task],
		["covered", 1500, task],
		["covered", 4000, task],
	];
}

const SHIELD: StepRows = [
	["uses", 25, "Charge {n} times with it"],
	["boosted", 25, "Destroy {n} robots with a charge"],
	["uses", 250, "Charge {n} times with it"],
	["boosted", 200, "Destroy {n} robots with a charge"],
	["boosted", 750, "Destroy {n} robots with a charge"],
];

const JUMP_BOOTS: StepRows = [
	["uses", 50, "Rocket jump {n} times wearing them"],
	["boosted", 10, "Destroy {n} robots while rocket jumping"],
	["uses", 300, "Rocket jump {n} times wearing them"],
	["boosted", 100, "Destroy {n} robots while rocket jumping"],
	["uses", 1500, "Rocket jump {n} times wearing them"],
];

const WATCH: StepRows = [
	["uses", 25, "Cloak {n} times"],
	["boosted", 25, "Destroy {n} robots within 5 seconds of uncloaking"],
	["uses", 250, "Cloak {n} times"],
	["boosted", 250, "Destroy {n} robots within 5 seconds of uncloaking"],
	["boosted", 1000, "Destroy {n} robots within 5 seconds of uncloaking"],
];

const WRENCH: StepRows = [
	["sentryKills", 100, SENTRY],
	["repaired", 5000, REPAIR],
	["sentryKills", 750, SENTRY],
	["repaired", 75_000, REPAIR],
	["sentryKills", 4000, SENTRY],
];

function foodSteps(eat: string): StepRows {
	return [
		["uses", 10, eat],
		["healing", 3000, "Heal {n} health with it, yours or a teammate's"],
		["uses", 75, eat],
		["healing", 20_000, "Heal {n} health with it, yours or a teammate's"],
		["uses", 400, eat],
	];
}

const ITEM_ROWS: Readonly<Record<string, StepRows>> = {
	// Scout
	"bonk-atomic-punch": [
		["uses", 10, "Drink {n} cans of Bonk!"],
		["blocked", 5000, "Dodge {n} damage while Bonked"],
		["uses", 75, "Drink {n} cans of Bonk!"],
		["blocked", 50_000, "Dodge {n} damage while Bonked"],
		["blocked", 200_000, "Dodge {n} damage while Bonked"],
	],
	"crit-a-cola": [
		["uses", 10, "Drink {n} cans of Crit-a-Cola"],
		["boosted", 50, "Destroy {n} robots with the mini-crits from a can"],
		["uses", 100, "Drink {n} cans of Crit-a-Cola"],
		["boosted", 300, "Destroy {n} robots with the mini-crits from a can"],
		["boosted", 1000, "Destroy {n} robots with the mini-crits from a can"],
	],
	"mad-milk": coverSteps("Cover {n} robots in Mad Milk"),
	// Soldier
	"base-jumper": [
		["uses", 25, "Open the parachute {n} times"],
		["boosted", 25, "Destroy {n} robots while parachuting"],
		["uses", 200, "Open the parachute {n} times"],
		["boosted", 100, "Destroy {n} robots while parachuting"],
		["boosted", 400, "Destroy {n} robots while parachuting"],
	],
	gunboats: JUMP_BOOTS,
	mantreads: JUMP_BOOTS,
	"rocket-jumper": [
		["uses", 25, "Rocket jump {n} times with it"],
		["boosted", 10, "Destroy {n} robots while rocket jumping"],
		["uses", 200, "Rocket jump {n} times with it"],
		["boosted", 75, "Destroy {n} robots while rocket jumping"],
		["boosted", 300, "Destroy {n} robots while rocket jumping"],
	],
	// Pyro
	"gas-passer": [
		["covered", 20, "Set {n} gassed robots on fire"],
		["covered", 100, "Set {n} gassed robots on fire"],
		["covered", 400, "Set {n} gassed robots on fire"],
		["covered", 1000, "Set {n} gassed robots on fire"],
		["covered", 3000, "Set {n} gassed robots on fire"],
	],
	"thermal-thruster": [
		["uses", 25, "Launch {n} times"],
		["boosted", 10, "Destroy {n} robots while in flight"],
		["uses", 250, "Launch {n} times"],
		["boosted", 75, "Destroy {n} robots while in flight"],
		["uses", 1500, "Launch {n} times"],
	],
	// Demoman
	"ali-babas-wee-booties": [
		["uses", 25, "Charge {n} times wearing them"],
		["boosted", 15, "Destroy {n} robots with a charge"],
		["uses", 250, "Charge {n} times wearing them"],
		["boosted", 100, "Destroy {n} robots with a charge"],
		["boosted", 500, "Destroy {n} robots with a charge"],
	],
	"chargin-targe": SHIELD,
	"splendid-screen": SHIELD,
	"sticky-jumper": [
		["uses", 25, "Sticky jump {n} times with it"],
		["boosted", 5, "Destroy {n} robots while sticky jumping"],
		["uses", 200, "Sticky jump {n} times with it"],
		["boosted", 40, "Destroy {n} robots while sticky jumping"],
		["uses", 1000, "Sticky jump {n} times with it"],
	],
	"tide-turner": SHIELD,
	// Heavy
	"buffalo-steak-sandvich": [
		["uses", 10, "Eat {n} steaks"],
		["boosted", 50, "Destroy {n} robots with the mini-crits from a steak"],
		["uses", 60, "Eat {n} steaks"],
		["boosted", 250, "Destroy {n} robots with the mini-crits from a steak"],
		["boosted", 750, "Destroy {n} robots with the mini-crits from a steak"],
	],
	"dalokohs-bar": [
		["uses", 10, "Eat {n} bars"],
		["uses", 75, "Eat {n} bars"],
		["healing", 5000, "Heal {n} health with it, yours or a teammate's"],
		["uses", 250, "Eat {n} bars"],
		["uses", 600, "Eat {n} bars"],
	],
	sandvich: foodSteps("Eat {n} Sandviches"),
	"second-banana": foodSteps("Eat {n} bananas"),
	// Engineer
	"construction-pda": [
		["uses", 25, BUILD],
		["sentryKills", 250, SENTRY],
		["uses", 200, BUILD],
		["sentryKills", 1500, SENTRY],
		["sentryKills", 5000, SENTRY],
	],
	"eureka-effect": [
		["sentryKills", 100, SENTRY],
		["repaired", 2500, REPAIR],
		["sentryKills", 750, SENTRY],
		["repaired", 40_000, REPAIR],
		["sentryKills", 4000, SENTRY],
	],
	gunslinger: [
		["sentryKills", 50, "Destroy {n} robots with your mini-sentries"],
		["sentryKills", 250, "Destroy {n} robots with your mini-sentries"],
		["kills", 25, "Destroy {n} robots with your bare metal hand"],
		["sentryKills", 750, "Destroy {n} robots with your mini-sentries"],
		["sentryKills", 3000, "Destroy {n} robots with your mini-sentries"],
	],
	jag: [
		["sentryKills", 100, SENTRY],
		["uses", 50, BUILD],
		["sentryKills", 750, SENTRY],
		["uses", 400, BUILD],
		["sentryKills", 4000, SENTRY],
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
		["healing", 500, "Regain {n} health while wearing it"],
		["healing", 3000, "Regain {n} health while wearing it"],
		["healing", 10_000, "Regain {n} health while wearing it"],
		["healing", 30_000, "Regain {n} health while wearing it"],
		["healing", 80_000, "Regain {n} health while wearing it"],
	],
	"darwins-danger-shield": [
		["blocked", 250, "Block {n} fire damage with it"],
		["blocked", 1000, "Block {n} fire damage with it"],
		["blocked", 3000, "Block {n} fire damage with it"],
		["blocked", 8000, "Block {n} fire damage with it"],
		["blocked", 20_000, "Block {n} fire damage with it"],
	],
	jarate: coverSteps("Cover {n} robots in Jarate"),
	razorback: [
		["saves", 1, "Stop a backstab with it"],
		["saves", 5, "Stop {n} backstabs with it"],
		["saves", 10, "Stop {n} backstabs with it"],
		["saves", 25, "Stop {n} backstabs with it"],
		["saves", 50, "Stop {n} backstabs with it"],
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
	"red-tape-recorder": coverSteps("Sap {n} robots"),
	sapper: coverSteps("Sap {n} robots"),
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
