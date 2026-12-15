// Each weapon's five steps: the track that sets how it is mastered, the
// signature step of weapons with a clear job in MvM, and the definitions the
// ranks are read from.

import { groupThousands } from "./lib/numbers";
import { type Tf2Weapon, WEAPONS } from "./weapon-mastery";
import type { WeaponCounter } from "./weapon-counters";

export interface WeaponStep {
	counter: WeaponCounter;
	goal: number;
	/** What to do, read as a contract: "Destroy 250 robots with it". */
	task: string;
}

/**
 * How a weapon is mastered. Weapons that kill count their kills, at a pace
 * set by how fast that slot kills robots. Weapons that help instead (banners,
 * shields, boots, lunchboxes, jars, PDAs, watches, sappers, wrenches) count
 * what the merc does while carrying them. Medi Guns count healing. Banners
 * count what they are for: being blown (the plugin counts each
 * deploy_buff_banner as a charge of the banner).
 */
export type WeaponTrack =
	| "primary"
	| "secondary"
	| "melee"
	| "worn"
	| "banner"
	| "medigun";

// The Soldier's banners: mastered by blowing them, not by robots destroyed.
const BANNERS: Readonly<Record<string, string>> = {
	"battalions-backup": "Sound the Battalion's Backup",
	"buff-banner": "Blow the Buff Banner",
	concheror: "Blow the Concheror",
};

// Weapons that are mastered by carrying them, not by their killing blows.
const WORN = new Set([
	"bonk-atomic-punch",
	"crit-a-cola",
	"mad-milk",
	"rocket-jumper",
	"buff-banner",
	"gunboats",
	"battalions-backup",
	"concheror",
	"mantreads",
	"base-jumper",
	"thermal-thruster",
	"gas-passer",
	"ali-babas-wee-booties",
	"chargin-targe",
	"sticky-jumper",
	"splendid-screen",
	"tide-turner",
	"sandvich",
	"dalokohs-bar",
	"buffalo-steak-sandvich",
	"second-banana",
	"gloves-of-running-urgently",
	"wrangler",
	"short-circuit",
	"wrench",
	"gunslinger",
	"southern-hospitality",
	"jag",
	"eureka-effect",
	"construction-pda",
	"razorback",
	"jarate",
	"darwins-danger-shield",
	"cozy-camper",
	"sapper",
	"red-tape-recorder",
	"invis-watch",
	"dead-ringer",
	"cloak-and-dagger",
]);

// Melee weapons that are a class's main way to kill, so they keep the
// primary pace: the Spy's knives.
const PRIMARY_PACE = new Set([
	"knife",
	"your-eternal-reward",
	"connivers-kunai",
	"big-earner",
	"spy-cicle",
]);

export function weaponTrack(weapon: Tf2Weapon): WeaponTrack {
	if (weapon.itemClass === "tf_weapon_medigun") {
		return "medigun";
	}
	if (weapon.id in BANNERS) {
		return "banner";
	}
	if (WORN.has(weapon.id) || weapon.slot === "pda" || weapon.slot === "pda2") {
		return "worn";
	}
	if (PRIMARY_PACE.has(weapon.id)) {
		return "primary";
	}
	if (weapon.slot === "melee") {
		return "melee";
	}
	return weapon.slot === "primary" ? "primary" : "secondary";
}

function step(counter: WeaponCounter, goal: number, task: string): WeaponStep {
	return { counter, goal, task };
}

/** The rank IV step: what this weapon is known for. */
type Signature = [WeaponCounter, number, string];

// Rank IV, per weapon, where the weapon has a clear job in Mann vs. Machine.
// Every other weapon gets its track's default.
const SIGNATURES: Readonly<Record<string, Signature>> = {
	// Scout
	"flying-guillotine": [
		"crits",
		100,
		"Destroy 100 robots with critical cleaver hits",
	],
	"sun-on-a-stick": [
		"crits",
		25,
		"Destroy 25 burning robots with critical hits",
	],
	// Soldier
	"rocket-launcher": ["tankDamage", 100_000, "Deal 100,000 damage to Tanks"],
	"direct-hit": ["giants", 100, "Destroy 100 giant robots"],
	"black-box": ["tankDamage", 75_000, "Deal 75,000 damage to Tanks"],
	"reserve-shooter": ["crits", 100, "Destroy 100 robots with mini-crits"],
	"market-gardener": [
		"crits",
		100,
		"Garden 100 robots: critical hits while rocket jumping",
	],
	// Pyro
	"flame-thrower": ["tankDamage", 100_000, "Deal 100,000 damage to Tanks"],
	backburner: [
		"crits",
		200,
		"Destroy 200 robots with critical hits from behind",
	],
	phlogistinator: ["crits", 300, "Destroy 300 robots with critical hits"],
	"flare-gun": [
		"crits",
		100,
		"Destroy 100 burning robots with critical flares",
	],
	detonator: ["crits", 50, "Destroy 50 burning robots with critical flares"],
	"scorch-shot": ["crits", 100, "Destroy 100 burning robots with mini-crits"],
	manmelter: ["crits", 50, "Destroy 50 robots with revenge crits"],
	axtinguisher: ["crits", 100, "Destroy 100 burning robots with critical hits"],
	"neon-annihilator": ["crits", 50, "Destroy 50 wet robots with critical hits"],
	// Demoman
	"grenade-launcher": ["tankDamage", 100_000, "Deal 100,000 damage to Tanks"],
	"loch-n-load": ["tankDamage", 100_000, "Deal 100,000 damage to Tanks"],
	"loose-cannon": ["crits", 50, "Destroy 50 robots with double donks"],
	"stickybomb-launcher": [
		"tankDamage",
		150_000,
		"Deal 150,000 damage to Tanks",
	],
	"scottish-resistance": [
		"tankDamage",
		150_000,
		"Deal 150,000 damage to Tanks",
	],
	"quickiebomb-launcher": [
		"tankDamage",
		100_000,
		"Deal 100,000 damage to Tanks",
	],
	eyelander: ["giants", 25, "Take 25 heads off giant robots"],
	// Heavy
	minigun: ["tankDamage", 250_000, "Deal 250,000 damage to Tanks"],
	natascha: ["giants", 75, "Slow and destroy 75 giant robots"],
	"brass-beast": ["tankDamage", 250_000, "Deal 250,000 damage to Tanks"],
	"killing-gloves-of-boxing": [
		"crits",
		50,
		"Destroy 50 robots with K.G.B. crits",
	],
	// Engineer
	"frontier-justice": ["crits", 200, "Destroy 200 robots with revenge crits"],
	// Medic
	"crusaders-crossbow": ["healing", 50_000, "Heal 50,000 health with bolts"],
	"medi-gun": ["charges", 150, "Deploy 150 ÜberCharges"],
	kritzkrieg: ["charges", 150, "Deploy 150 Kritzkrieg charges"],
	"quick-fix": ["charges", 150, "Deploy 150 Quick-Fix charges"],
	vaccinator: ["charges", 300, "Pop 300 Vaccinator bubbles"],
	amputator: ["healing", 20_000, "Heal 20,000 health with the Amputator out"],
	// Sniper
	"sniper-rifle": ["headshots", 300, "Land 300 headshots"],
	huntsman: ["headshots", 200, "Land 200 headshots"],
	"sydney-sleeper": [
		"busters",
		25,
		"Destroy 25 Sentry Busters before they blow",
	],
	"bazaar-bargain": ["headshots", 300, "Land 300 headshots"],
	machina: ["headshots", 300, "Land 300 headshots"],
	"hitmans-heatmaker": ["headshots", 300, "Land 300 headshots"],
	classic: ["headshots", 200, "Land 200 headshots"],
	"cleaners-carbine": ["crits", 100, "Destroy 100 robots with mini-crits"],
	bushwacka: ["crits", 100, "Destroy 100 robots with critical hits"],
	// Spy
	ambassador: ["headshots", 100, "Land 100 headshots"],
	diamondback: ["crits", 100, "Destroy 100 robots with stored crits"],
	knife: ["backstabs", 500, "Backstab 500 robots"],
	"your-eternal-reward": ["backstabs", 500, "Backstab 500 robots"],
	"connivers-kunai": ["backstabs", 500, "Backstab 500 robots"],
	"big-earner": ["backstabs", 500, "Backstab 500 robots"],
	"spy-cicle": ["backstabs", 500, "Backstab 500 robots"],
};

function stepsFor(weapon: Tf2Weapon): readonly WeaponStep[] {
	const track = weaponTrack(weapon);
	const signature = SIGNATURES[weapon.id];
	const rankFour = (fallback: WeaponStep): WeaponStep =>
		signature ? step(signature[0], signature[1], signature[2]) : fallback;
	switch (track) {
		case "medigun":
			return [
				step("healing", 10_000, "Heal 10,000 health"),
				step("healing", 100_000, "Heal 100,000 health"),
				step("charges", 25, "Deploy 25 charges"),
				rankFour(step("charges", 150, "Deploy 150 charges")),
				step("healing", 1_000_000, "Heal 1,000,000 health"),
			];
		case "banner": {
			const blow = BANNERS[weapon.id] ?? "Blow it";
			return [
				step("charges", 10, `${blow} 10 times`),
				step("charges", 50, `${blow} 50 times`),
				step("clears", 5, "Clear 5 missions with it equipped"),
				rankFour(step("charges", 250, `${blow} 250 times`)),
				step("charges", 1000, `${blow} 1,000 times`),
			];
		}
		case "worn":
			return [
				step("worn", 100, "Destroy 100 robots with it equipped"),
				step("worn", 500, "Destroy 500 robots with it equipped"),
				step("wornGiants", 25, "Destroy 25 giant robots with it equipped"),
				rankFour(step("clears", 15, "Clear 15 missions with it equipped")),
				step("worn", 4000, "Destroy 4,000 robots with it equipped"),
			];
		default: {
			const pace = {
				melee: { first: 10, giants: 5, last: 300, second: 50, tank: 10_000 },
				primary: {
					first: 50,
					giants: 25,
					last: 2000,
					second: 250,
					tank: 50_000,
				},
				secondary: {
					first: 25,
					giants: 10,
					last: 1000,
					second: 150,
					tank: 20_000,
				},
			}[track];
			return [
				step(
					"kills",
					pace.first,
					`Destroy ${groupThousands(pace.first)} robots with it`
				),
				step(
					"kills",
					pace.second,
					`Destroy ${groupThousands(pace.second)} robots with it`
				),
				step(
					"giants",
					pace.giants,
					`Destroy ${groupThousands(pace.giants)} giant robots with it`
				),
				rankFour(
					step(
						"tankDamage",
						pace.tank,
						`Deal ${groupThousands(pace.tank)} damage to Tanks with it`
					)
				),
				step(
					"kills",
					pace.last,
					`Destroy ${groupThousands(pace.last)} robots with it`
				),
			];
		}
	}
}

export interface WeaponMasteryDefinition {
	weapon: Tf2Weapon;
	track: WeaponTrack;
	/** The five ranks' steps, in order. */
	steps: readonly WeaponStep[];
	/** The count the Strange rank is read from: the Rank I step's counter, charges for Medi Guns. */
	strangeCounter: WeaponCounter;
}

export const WEAPON_MASTERY: readonly WeaponMasteryDefinition[] = WEAPONS.map(
	(weapon) => {
		const steps = stepsFor(weapon);
		return {
			steps,
			// A Medi Gun's first steps count health healed, which runs into
			// the thousands in a wave; its Strange rank counts charges, as
			// TF2's Strange Medi Guns count Ubers.
			strangeCounter:
				weaponTrack(weapon) === "medigun"
					? "charges"
					: (steps[0] as WeaponStep).counter,
			track: weaponTrack(weapon),
			weapon,
		};
	}
);

const MASTERY_BY_ID = new Map(
	WEAPON_MASTERY.map((definition) => [definition.weapon.id, definition])
);

export function weaponMasteryDefinition(
	id: string
): WeaponMasteryDefinition | undefined {
	return MASTERY_BY_ID.get(id);
}
