// The Full Roster (#256): the Expedition mission the plugin writes from the
// lists of exp_roster_bots.inc sends every robot of the Collector Book; its
// Tank is Defend the Fort's, and off in plain Expeditions (#161). This reads
// those lists; the plugin's own self-test ("expeditions run the full roster")
// reads the popfile it really writes.

import { describe, expect, test } from "bun:test";

import type { PopKv } from "../src";
import { gauntletTemplate, MVM_ROBOTS, parsePopKv } from "../src";
import { defined, numbers, pluginSource } from "./plugin-source";

const BOTS = pluginSource("exp_roster_bots.inc");
const TANK = pluginSource("exp_roster_tank.inc");
const ROSTER = pluginSource("exp_roster.inc");

/** The robot of the book behind each TF2 template, without "T_TFBot_". */
const TEMPLATE_ROBOT: Readonly<Record<string, string>> = {
	Chief_Demo_Atomic: "sir-nukesalot",
	Chief_Gauntlet: "captain-punch",
	Chief_Soldier: "sergeant-crits",
	Chief_Soldier_RocketPush: "chief-blast-soldier",
	Demo_Burst: "burst-fire-demo",
	Demoman_Knight: "demoknight",
	Demoman_Samurai: "samurai-demo",
	Engineer_Sentry_Teleporter: "engineer",
	Giant_Demo_Burst: "giant-burst-fire-demo",
	Giant_Demo_RapidFire: "giant-rapid-fire-demoman",
	Giant_DemoMan_PrinceTavish: "giant-demoknight",
	Giant_Heavyweapons: "giant-heavy",
	Giant_Heavyweapons_Deflector: "giant-deflector-heavy",
	Giant_Heavyweapons_Shotgun: "giant-shotgun-heavy",
	Giant_Medic: "giant-medic",
	Giant_Metalbeard: "major-bomber",
	Giant_Pyro: "giant-pyro",
	Giant_Pyro_Flare_Spammer: "giant-flare-pyro",
	Giant_Scout: "giant-scout",
	Giant_Scout_Baseball: "major-league-scout",
	Giant_Scout_Baseball_Armored: "armored-sandman-scout",
	Giant_Scout_FAN: "force-a-nature-super-scout",
	Giant_Scout_Fast: "super-scout",
	Giant_Scout_Jumping_Sandman: "giant-jumping-sandman",
	Giant_Soldier: "giant-soldier",
	Giant_Soldier_Crit: "giant-charged-soldier",
	Giant_Soldier_Extended_Battalion: "giant-battalion-soldier",
	Giant_Soldier_Extended_Buff_Banner: "giant-buff-banner-soldier",
	Giant_Soldier_Extended_Concheror: "giant-concheror-soldier",
	Giant_Soldier_RocketPush: "giant-blast-soldier",
	Giant_Soldier_RocketShotgun: "giant-black-box-soldier",
	Giant_Soldier_SlowBarrage: "colonel-barrage",
	Giant_Soldier_Spammer: "giant-rapid-fire-soldier",
	Giant_Soldier_Spammer_Reload: "giant-burst-fire-soldier",
	Heavy_IronFist_Airblast: "steel-gauntlet-pusher",
	Heavyweapons_Fist: "steel-gauntlet",
	Heavyweapons_Gnome: "heavy-mittens",
	Heavyweapons_Heavyweight_Champ: "heavyweight-champ",
	Heavyweapons_Shotgun: "heavy-shotgun",
	Medic: "uber-medic",
	Medic_QuickFix: "quick-fix-medic",
	Pyro_Flaregun: "flare-pyro",
	ScorchShot: "pyro-pusher",
	ScorchShot_FastShot: "fast-scorch-shot",
	Scout_FAN: "force-a-nature-scout",
	Scout_Sandman: "minor-league-scout",
	Scout_Sandman_FastCharge: "hyper-league-scout",
	Scout_Shortstop: "shortstop-scout",
	SentryBuster: "sentry-buster",
	Sniper: "sniper",
	Sniper_Huntsman: "bowman",
	Sniper_Huntsman_Spammer: "bowman-rapid-fire",
	Sniper_Razorback: "razorback-sniper",
	Sniper_Sydney_Sleeper: "sydney-sniper",
	Soldier_Buff_Banner: "buff-soldier",
	Soldier_Extended_Battalion: "extended-backup-soldier",
	Soldier_Extended_Buff_Banner: "extended-buff-soldier",
	Soldier_Extended_Concheror: "extended-conch-soldier",
	Soldier_RocketPush: "blast-soldier",
	Soldier_RocketShotgun: "black-box-soldier",
	Spy: "spy",
};

/** The strings of a list whose strings hold braces and escaped quotes. */
function entries(name: string): string[] {
	const list = BOTS.match(
		new RegExp(`char ${name}\\[\\]\\[\\] =\\s*\\{([\\s\\S]*?)\\r?\\n\\};`)
	)?.[1];
	if (!list) {
		throw new Error(`${name} not found in the plugin`);
	}
	return [...list.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((part) =>
		(part[1] ?? "").replaceAll('\\"', '"')
	);
}

/** A robot the missions send: `#define NAME "Template ..."`. */
const mission = (name: string): string => defined(BOTS, name).trim();

/** The keys of one entry, read as TF2 reads its TFBot block. */
function bot(entry: string): PopKv {
	const block = parsePopKv(`TFBot { ${entry} }`)[0]?.[1];
	if (!Array.isArray(block)) {
		throw new Error(`not one TFBot block: ${entry}`);
	}
	return block;
}

function value(keys: PopKv, key: string): string | null {
	const found = keys.find(([name]) => name === key)?.[1];
	return typeof found === "string" ? found : null;
}

const bookClass = (className: string): string => {
	const lower = className.toLowerCase();
	return lower === "heavyweapons" ? "heavy" : lower;
};

/** The book's robot an entry spawns as; throws on one it does not know. */
function robotOf(entry: string): (typeof MVM_ROBOTS)[number] {
	const keys = bot(entry);
	const name = value(keys, "Name");
	const template = value(keys, "Template");
	const stock = template ? gauntletTemplate(template) : undefined;
	if (template && !stock) {
		throw new Error(`${template} is no TF2 template`);
	}
	const className = bookClass(stock?.className ?? value(keys, "Class") ?? "");
	const id = TEMPLATE_ROBOT[template?.replace("T_TFBot_", "") ?? ""];
	const robot = MVM_ROBOTS.find((known) => {
		if (name) {
			return known.name === name;
		}
		return template ? known.id === id : known.id === className;
	});
	if (robot?.className?.toLowerCase() !== className) {
		throw new Error(`no robot of the Collector Book: ${entry}`);
	}
	return robot;
}

const ROBOTS = entries("g_RenownRosterRobots");
const GIANTS = entries("g_RenownRosterGiants");
const BOSSES = entries("g_RenownRosterBosses");
const SNIPERS = entries("g_RenownRosterSnipers");
const MISSIONS = [
	mission("RENOWN_ROSTER_BUSTER_BOT"),
	mission("RENOWN_ROSTER_SPY_BOT"),
	mission("RENOWN_ROSTER_ENGINEER_BOT"),
];
const BATCHES = Number(defined(ROSTER, "RENOWN_ROSTER_BATCHES"));

const neverFalls = (counts: readonly number[]): boolean =>
	counts.every((count, index) => count >= (counts[index - 1] ?? 0));

describe("the plugin's Full Roster", () => {
	test("has every robot of the Collector Book once, and the Tank apart", () => {
		const sent = [...ROBOTS, ...GIANTS, ...BOSSES, ...SNIPERS, ...MISSIONS]
			.map((entry) => robotOf(entry).id)
			.concat("tank");
		expect(sent.toSorted()).toEqual(
			MVM_ROBOTS.map((robot) => robot.id).toSorted()
		);
	});

	test("has each kind in its own list", () => {
		const kinds = (list: readonly string[]) => [
			...new Set(list.map((entry) => robotOf(entry).kind)),
		];
		expect(kinds(ROBOTS)).toEqual(["robot"]);
		expect(kinds(GIANTS)).toEqual(["giant"]);
		expect(kinds(BOSSES)).toEqual(["boss"]);
		expect(kinds(SNIPERS)).toEqual(["support"]);
	});

	test("deals every robot out over its batches", () => {
		const featured = Number(defined(BOTS, "RENOWN_ROSTER_FEATURED"));
		expect(BATCHES * featured).toBe(ROBOTS.length);
		const giants = numbers(BOTS, "g_RenownRosterGiantCount");
		expect(giants).toHaveLength(BATCHES);
		expect(giants.reduce((sum, count) => sum + count, 0)).toBe(GIANTS.length);
		const every = Number(defined(BOTS, "RENOWN_ROSTER_SNIPER_EVERY"));
		expect(Math.floor(BATCHES / every)).toBe(SNIPERS.length);
		const tank = Number(defined(ROSTER, "RENOWN_ROSTER_TANK_BATCH"));
		expect(tank).toBeGreaterThanOrEqual(1);
		expect(tank).toBeLessThanOrEqual(BATCHES);
	});

	test("gives each boss its own batch, off Renown's own on every 4th", () => {
		const batches = numbers(BOTS, "g_RenownRosterBossBatch");
		expect(batches).toHaveLength(BOSSES.length);
		expect(new Set(batches).size).toBe(BOSSES.length);
		for (const batch of batches) {
			expect(batch % 4).not.toBe(0);
			expect(batch).toBeGreaterThanOrEqual(1);
			expect(batch).toBeLessThanOrEqual(BATCHES);
		}
	});

	test("gets harder batch by batch", () => {
		const robots = numbers(BOTS, "g_RenownRosterRobotCount");
		expect(robots).toHaveLength(BATCHES);
		expect(neverFalls(robots)).toBe(true);
		expect(neverFalls(numbers(BOTS, "g_RenownRosterGiantCount"))).toBe(true);
		expect(neverFalls(numbers(BOTS, "g_RenownRosterGiantActive"))).toBe(true);
	});

	test("leaves the Tank out of plain Expeditions unless it is turned on", () => {
		expect(TANK).toContain('CreateConVar("renown_expedition_roster_tank", "0"');
	});

	test("writes a Tank that cannot open the hatch", () => {
		const written = TANK.split("\n").filter((line) =>
			line.includes("WriteLine(")
		);
		expect(written.some((line) => line.includes("StartingPathTrackNode"))).toBe(
			true
		);
		expect(written.join("\n")).not.toContain("OnBombDroppedOutput");
	});
});
