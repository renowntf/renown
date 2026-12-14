// The robots a generated Gauntlet mission may send, and what each costs
// against a wave's budget (gauntlet-procgen.ts). Every template is one of
// TF2's own in robot_standard.pop or robot_giant.pop, and its wave bar icon is
// one the Renown roster knows (mvm-robots.generated.ts), so heads, charged
// robots and the robot log treat it like any stock robot. A "@Class" entry is
// a plain robot of that class with no template.

import { GAUNTLET_TEMPLATES } from "./gauntlet-map-routes.generated";
import type {
	GauntletRobotKind,
	GauntletTemplate,
	GauntletTier,
} from "./gauntlet-procgen-types";

export interface GauntletRobot {
	className: string;
	/** Budget points one robot costs. */
	cost: number;
	health: number;
	icon: string;
	kind: GauntletRobotKind;
	/** The lowest tier that sends it. */
	minTier: GauntletTier;
	/** The first wave that sends it. */
	minWave: number;
	/** The template, or "@Class" for a plain robot. */
	template: string;
}

/** Health of each class with no template, as TF2 gives it. */
const CLASS_HEALTH: Record<string, number> = {
	demoman: 175,
	engineer: 125,
	heavyweapons: 300,
	medic: 150,
	pyro: 175,
	scout: 125,
	sniper: 125,
	soldier: 200,
	spy: 125,
};

/** Budget points of a common robot of each class at its class's health. */
const CLASS_COST: Record<string, number> = {
	demoman: 3,
	heavyweapons: 4,
	pyro: 3,
	scout: 2,
	sniper: 3,
	soldier: 3,
};

/** The wave bar icon TF2 shows for a robot with no ClassIcon. */
const CLASS_ICON: Record<string, string> = {
	demoman: "demo",
	engineer: "engineer",
	heavyweapons: "heavy",
	medic: "medic",
	pyro: "pyro",
	scout: "scout",
	sniper: "sniper",
	soldier: "soldier",
	spy: "spy",
};

/** Health points of a giant per budget point; a crit giant costs half again. */
const GIANT_HEALTH_PER_COST = 250;
/** Health points of a boss per budget point. */
export const BOSS_HEALTH_PER_COST = 1000;
const GIANT_MIN_COST = 8;
const CRIT_TEMPLATES = new Set([
	"T_TFBot_Giant_Soldier_Crit",
	"T_TFBot_Heavyweapons_Gnome",
]);

type Pick = readonly [
	template: string,
	minTier: GauntletTier,
	minWave?: number,
];

const COMMONS: readonly Pick[] = [
	["T_TFBot_Scout_Melee", 0],
	["T_TFBot_Scout_Fish", 0],
	["T_TFBot_Scout_Sandman", 0],
	["T_TFBot_Scout_Scattergun_SlowFire", 0],
	["T_TFBot_Scout_FAN", 1],
	["T_TFBot_Scout_Shortstop", 1, 4],
	["T_TFBot_Scout_Wrap_Assassin", 1],
	["@Soldier", 0],
	["T_TFBot_Soldier_Buff_Banner", 1],
	["T_TFBot_Soldier_RocketShotgun", 1],
	["T_TFBot_Soldier_Extended_Concheror", 2],
	["T_TFBot_Soldier_Extended_Battalion", 2],
	["T_TFBot_Soldier_RocketPush", 2],
	["@Pyro", 0],
	["T_TFBot_Pyro_Flaregun", 1],
	["T_TFBot_ScorchShot", 2],
	["T_TFBot_Demoman", 0],
	["T_TFBot_Demoman_Knight", 0],
	["T_TFBot_Demo_Burst", 2],
	["T_TFBot_Demoman_Samurai", 2, 4],
	["@Heavyweapons", 0],
	["T_TFBot_Heavyweapons_Heavyweight_Champ", 0],
	["T_TFBot_Heavyweapons_Shotgun", 1],
	["T_TFBot_Heavyweapons_Fist", 1, 4],
	["T_TFBot_Heavyweapons_Gnome", 2, 6],
	["T_TFBot_Sniper_Huntsman", 1],
];

const GIANTS: readonly Pick[] = [
	["T_TFBot_Giant_Soldier", 0],
	["T_TFBot_Giant_Pyro", 0],
	["T_TFBot_Giant_Demoman", 0],
	["T_TFBot_Giant_Heavyweapons", 0],
	["T_TFBot_Giant_Scout_Fast", 0],
	["T_TFBot_Giant_Scout_FAN", 1],
	["T_TFBot_Giant_Scout_Baseball", 1],
	["T_TFBot_Giant_Demo_RapidFire", 1],
	["T_TFBot_Giant_Heavyweapons_Shotgun", 1],
	["T_TFBot_Giant_Soldier_Spammer", 1],
	["T_TFBot_Giant_DemoMan_PrinceTavish", 1],
	["T_TFBot_Giant_Heavyweapons_Deflector", 2],
	["T_TFBot_Giant_Soldier_Spammer_Reload", 2],
	["T_TFBot_Giant_Soldier_Extended_Buff_Banner", 2],
	["T_TFBot_Giant_Soldier_Extended_Concheror", 2],
	["T_TFBot_Giant_Soldier_Extended_Battalion", 2],
	["T_TFBot_Giant_Soldier_RocketShotgun", 2],
	["T_TFBot_Giant_Soldier_RocketPush", 2],
	["T_TFBot_Giant_Demo_Burst", 2],
	["T_TFBot_Giant_Pyro_Flare_Spammer", 2],
	["T_TFBot_Giant_Scout_Bonk", 2],
	["T_TFBot_Giant_Scout_Jumping_Sandman", 2],
	["T_TFBot_Giant_Soldier_Crit", 3],
	["T_TFBot_Giant_Scout_Baseball_Armored", 3],
	["T_TFBot_Giant_Soldier_SlowBarrage", 3],
	["T_TFBot_Soldier_BurstFire", 3],
];

const BOSSES: readonly Pick[] = [
	["T_TFBot_Giant_Major_League", 0],
	["T_TFBot_Giant_Metalbeard", 1],
	["T_TFBot_Chief_Soldier_Atomic", 2],
	["T_TFBot_Chief_Tavish", 2],
	["T_TFBot_Chief_Pyro", 2],
	["T_TFBot_Chief_Soldier", 3],
	["T_TFBot_Chief_Gauntlet", 3],
	["T_TFBot_Chief_Demo_Atomic", 3],
	["T_TFBot_Chief_Soldier_RocketPush", 3],
	["T_TFBot_Chief_Soldier_Extended_Concheror", 3],
	["T_TFBot_Giant_Demo_Spammer_Reload_Chief", 3],
];

/** The Sentry Buster, sent by the DestroySentries mission. */
export const GAUNTLET_BUSTER = "T_TFBot_SentryBuster";

/** Support robots of the Sniper, Spy and Engineer missions. */
export const GAUNTLET_SUPPORT = {
	engineer: ["T_TFBot_Engineer_Sentry_Battle"],
	sniper: [
		"T_TFBot_Sniper",
		"T_TFBot_Sniper_Razorback",
		"T_TFBot_Sniper_Sydney_Sleeper",
	],
	spy: ["T_TFBot_Spy"],
} as const;

const byName = new Map(
	GAUNTLET_TEMPLATES.map((template) => [template.name, template])
);

/** A template of robot_standard.pop or robot_giant.pop, by name. */
export function gauntletTemplate(name: string): GauntletTemplate | undefined {
	return byName.get(name);
}

/** The wave bar icon TF2 shows for a template or a "@Class" robot. */
export function gauntletIcon(template: string): string {
	if (template.startsWith("@")) {
		return CLASS_ICON[template.slice(1).toLowerCase()] ?? "";
	}
	const found = byName.get(template);
	if (!found) {
		return "";
	}
	return found.icon || (CLASS_ICON[found.className.toLowerCase()] ?? "");
}

function robot(pick: Pick, kind: GauntletRobotKind): GauntletRobot {
	const [template, minTier, minWave = 1] = pick;
	const plain = template.startsWith("@");
	const found = plain ? undefined : byName.get(template);
	const className = (
		plain ? template.slice(1) : (found?.className ?? "")
	).toLowerCase();
	const health = found?.health || (CLASS_HEALTH[className] ?? 0);
	const crit = CRIT_TEMPLATES.has(template) ? 1.5 : 1;
	let cost: number;
	if (kind === "boss") {
		cost = Math.round(health / BOSS_HEALTH_PER_COST);
	} else if (kind === "giant") {
		cost = Math.max(
			GIANT_MIN_COST,
			Math.round((health / GIANT_HEALTH_PER_COST) * crit)
		);
	} else {
		const base = CLASS_COST[className] ?? 3;
		const tougher = Math.max(1, health / (CLASS_HEALTH[className] ?? health));
		cost = Math.max(1, Math.round(base * tougher * crit));
	}
	return {
		className,
		cost,
		health,
		icon: gauntletIcon(template),
		kind,
		minTier,
		minWave,
		template,
	};
}

/** Every robot a generated mission may send, cheapest first per kind. */
export const GAUNTLET_ROBOTS: readonly GauntletRobot[] = [
	...COMMONS.map((pick) => robot(pick, "common")),
	...GIANTS.map((pick) => robot(pick, "giant")),
	...BOSSES.map((pick) => robot(pick, "boss")),
];

/** The robots of a kind a tier may send on a wave. */
export function gauntletRobotPool(
	kind: GauntletRobotKind,
	tier: GauntletTier,
	wave: number
): GauntletRobot[] {
	return GAUNTLET_ROBOTS.filter(
		(entry) =>
			entry.kind === kind && entry.minTier <= tier && entry.minWave <= wave
	);
}
