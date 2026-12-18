// Each weapon's five steps: the track that sets how it is mastered, the
// signature step of weapons with a clear job in MvM, and the definitions the
// ranks are read from.

import { groupThousands } from "./lib/numbers";
import type { WeaponCounter } from "./weapon-counters";
import { ITEM_STEPS, type WeaponStep } from "./weapon-items";
import { type Tf2Weapon, WEAPONS } from "./weapon-mastery";

/**
 * How a weapon is mastered. Weapons that kill count their kills, at a pace
 * set by how fast that slot kills robots. Items that help instead (shields,
 * boots, lunchboxes, jars, watches, sappers, wrenches) count the job they do
 * (weapon-items.ts). Medi Guns count healing. Banners count what they are
 * for: being blown (the plugin counts each deploy_buff_banner as a charge of
 * the banner) and the allies inside the buff.
 */
export type WeaponTrack =
	| "primary"
	| "secondary"
	| "melee"
	| "item"
	| "banner"
	| "medigun";

// The Soldier's banners: mastered by blowing them, not by robots destroyed.
const BANNERS: Readonly<Record<string, string>> = {
	"battalions-backup": "Sound the Battalion's Backup",
	"buff-banner": "Blow the Buff Banner",
	concheror: "Blow the Concheror",
};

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
	if (ITEM_STEPS.has(weapon.id)) {
		return "item";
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

// The share of its damage a weapon keeps after a flat damage penalty, from
// its tooltip ("-75% damage penalty"). Afterburn and sapper penalties do not
// count: they are not what hits a Tank.
function damageShare(weapon: Tf2Weapon): number {
	for (const line of weapon.lines) {
		const penalty = /^-(\d+)% damage penalty$/i.exec(line.text);
		if (penalty) {
			return 1 - Number(penalty[1]) / 100;
		}
	}
	return 1;
}

/**
 * The Rank IV Tank damage goal of a weapon without a signature step. A weapon
 * that hits softer needs as much less, rounded to 500: the Fan O'War keeps
 * 25% of its damage, so 2,500 instead of a melee's 10,000 (#226).
 */
export function tankDamageGoal(weapon: Tf2Weapon, base: number): number {
	return Math.max(500, Math.round((base * damageShare(weapon)) / 500) * 500);
}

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
				step("allies", 250, "Buff 250 allies with it"),
				step("charges", 250, `${blow} 250 times`),
				step("charges", 1000, `${blow} 1,000 times`),
			];
		}
		case "item":
			return ITEM_STEPS.get(weapon.id) ?? [];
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
			const tank = tankDamageGoal(weapon, pace.tank);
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
						tank,
						`Deal ${groupThousands(tank)} damage to Tanks with it`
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
