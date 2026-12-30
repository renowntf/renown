// The weapon mastery goals from before they were raised (#216). They never
// change: a merc who reached a rank under them keeps it (weapon-kept.ts).
// Only the goals are here; each step still counts what it did.

import {
	tankDamageGoal,
	type WeaponMasteryDefinition,
	type WeaponTrack,
} from "./weapon-steps";

type Goals = readonly [number, number, number, number, number];

const TRACK_GOALS: Readonly<Record<Exclude<WeaponTrack, "item">, Goals>> = {
	banner: [10, 50, 250, 250, 1000],
	medigun: [10_000, 100_000, 25, 150, 1_000_000],
	melee: [10, 50, 5, 10_000, 300],
	primary: [50, 250, 25, 50_000, 2000],
	secondary: [25, 150, 10, 20_000, 1000],
};

/** Rank IV of the weapons with a signature step. */
const SIGNATURE_GOALS: Readonly<Record<string, number>> = {
	ambassador: 100,
	amputator: 20_000,
	axtinguisher: 100,
	backburner: 200,
	"bazaar-bargain": 300,
	"big-earner": 500,
	"black-box": 75_000,
	"brass-beast": 250_000,
	bushwacka: 100,
	classic: 200,
	"cleaners-carbine": 100,
	"connivers-kunai": 500,
	"crusaders-crossbow": 50_000,
	detonator: 50,
	diamondback: 100,
	"direct-hit": 100,
	eyelander: 25,
	"flame-thrower": 100_000,
	"flare-gun": 100,
	"flying-guillotine": 100,
	"frontier-justice": 200,
	"grenade-launcher": 100_000,
	"hitmans-heatmaker": 300,
	huntsman: 200,
	"killing-gloves-of-boxing": 50,
	knife: 500,
	kritzkrieg: 150,
	"loch-n-load": 100_000,
	"loose-cannon": 50,
	machina: 300,
	manmelter: 50,
	"market-gardener": 100,
	"medi-gun": 150,
	minigun: 250_000,
	natascha: 75,
	"neon-annihilator": 50,
	phlogistinator: 300,
	"quick-fix": 150,
	"quickiebomb-launcher": 100_000,
	"reserve-shooter": 100,
	"rocket-launcher": 100_000,
	"scorch-shot": 100,
	"scottish-resistance": 150_000,
	"sniper-rifle": 300,
	"spy-cicle": 500,
	"stickybomb-launcher": 150_000,
	"sun-on-a-stick": 25,
	"sydney-sleeper": 25,
	vaccinator: 300,
	"your-eternal-reward": 500,
};

const ITEM_GOALS: Readonly<Record<string, Goals>> = {
	"ali-babas-wee-booties": [25, 15, 250, 100, 500],
	"base-jumper": [25, 25, 200, 100, 400],
	"bonk-atomic-punch": [10, 5000, 75, 50_000, 200_000],
	"buffalo-steak-sandvich": [10, 50, 60, 250, 750],
	"chargin-targe": [25, 25, 250, 200, 750],
	"cloak-and-dagger": [25, 25, 250, 250, 1000],
	"construction-pda": [25, 250, 200, 1500, 5000],
	"cozy-camper": [500, 3000, 10_000, 30_000, 80_000],
	"crit-a-cola": [10, 50, 100, 300, 1000],
	"dalokohs-bar": [10, 75, 5000, 250, 600],
	"darwins-danger-shield": [250, 1000, 3000, 8000, 20_000],
	"dead-ringer": [5, 5000, 50, 50_000, 250],
	"eureka-effect": [100, 2500, 750, 40_000, 4000],
	"gas-passer": [20, 100, 400, 1000, 3000],
	gunboats: [50, 10, 300, 100, 1500],
	gunslinger: [50, 250, 25, 750, 3000],
	"invis-watch": [25, 25, 250, 250, 1000],
	jag: [100, 50, 750, 400, 4000],
	jarate: [25, 150, 500, 1500, 4000],
	"mad-milk": [25, 150, 500, 1500, 4000],
	mantreads: [50, 10, 300, 100, 1500],
	razorback: [1, 5, 10, 25, 50],
	"red-tape-recorder": [25, 150, 500, 1500, 4000],
	"rocket-jumper": [25, 10, 200, 75, 300],
	sandvich: [10, 3000, 75, 20_000, 400],
	sapper: [25, 150, 500, 1500, 4000],
	"second-banana": [10, 3000, 75, 20_000, 400],
	"short-circuit": [25, 100, 5, 250, 500],
	"southern-hospitality": [100, 5000, 750, 75_000, 4000],
	"splendid-screen": [25, 25, 250, 200, 750],
	"sticky-jumper": [25, 5, 200, 40, 1000],
	"thermal-thruster": [25, 10, 250, 75, 1500],
	"tide-turner": [25, 25, 250, 200, 750],
	wrangler: [50, 250, 750, 1500, 3000],
	wrench: [100, 5000, 750, 75_000, 4000],
};

/** The five goals a weapon had before they were raised. */
export function weaponGoalsBefore(
	definition: WeaponMasteryDefinition
): readonly number[] {
	const { track, weapon } = definition;
	if (track === "item") {
		return ITEM_GOALS[weapon.id] ?? definition.steps.map((step) => step.goal);
	}
	const goals = TRACK_GOALS[track];
	const signature = SIGNATURE_GOALS[weapon.id];
	return goals.map((goal, index) => {
		if (index !== 3) {
			return goal;
		}
		if (signature !== undefined) {
			return signature;
		}
		return definition.steps[index]?.counter === "tankDamage"
			? tankDamageGoal(weapon, goal)
			: goal;
	});
}
