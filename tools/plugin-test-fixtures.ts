// The plugin test's fixtures file (tools/plugin-test.ts, step 1): game-data's
// own answers for robot ids, bounty ids, UTC dates, Casual XP levels,
// modifiers and the held ones, star times, the Gauntlet (plugin-test-fixtures-gauntlet.ts),
// robot heads (plugin-test-fixtures-heads.ts) and weapon looks
// (plugin-test-fixtures-weapon-looks.ts), written as KeyValues for the
// plugin's tests to check themselves against (scripting/renown/tests.inc).

import {
	casualXpRequiredForLevel,
	fallbackPlan,
	HELD_MODIFIERS,
	MODIFIERS,
	MVM_ROBOTS,
	RECONNECT_GRACE_SECONDS,
	ROBOT_CLASSES,
	type RobotClass,
	robotGameId,
	robotIdFromName,
	wavePar,
} from "../packages/game-data/src/index";
import { MVM_WAVE_PLANS } from "../packages/game-data/src/mvm-wave-pars.generated";
import { gauntletFixtureLines } from "./plugin-test-fixtures-gauntlet";
import { headFixtureLines } from "./plugin-test-fixtures-heads";
import { mvmStatFixtureLines } from "./plugin-test-fixtures-mvm-stats";
import { weaponLookFixtureLines } from "./plugin-test-fixtures-weapon-looks";

/** KeyValues text: quotes and backslashes cannot be written safely. */
function kvString(value: string): string {
	if (/["\\\r\n]/.test(value)) {
		throw new Error(
			`fixture text cannot hold quotes, backslashes or line breaks: ${value}`
		);
	}
	return `"${value}"`;
}

function robotClassOf(className: string | null): RobotClass | null {
	if (!className) {
		return null;
	}
	const lower = className.toLowerCase();
	const robotClass = ROBOT_CLASSES.find((entry) => entry === lower);
	if (!robotClass) {
		throw new Error(`unknown robot class ${className}`);
	}
	return robotClass;
}

interface RobotIdCase {
	class: RobotClass;
	name: string;
}

/** The named robots of TF2's population files, with their class. */
function rosterCases(): RobotIdCase[] {
	const cases: RobotIdCase[] = [];
	for (const robot of MVM_ROBOTS) {
		const robotClass = robotClassOf(robot.className);
		// A Tank has no name to read; the plugin calls it "tank".
		if (!robotClass || /["\\]/.test(robot.name)) {
			continue;
		}
		cases.push({ class: robotClass, name: robot.name });
	}
	return cases;
}

/** Names the plugin and game-data must turn into the same robot id. */
function robotIdCases(): RobotIdCase[] {
	const cases = new Map<string, RobotIdCase>();
	for (const entry of rosterCases()) {
		cases.set(entry.name, entry);
	}
	const edges: [string, RobotClass][] = [
		["", "soldier"],
		["TFBot", "heavy"],
		["tfbot", "scout"],
		// The class name TF2 gives an unnamed Heavy.
		["Heavyweapons", "heavy"],
		["!!!", "pyro"],
		["  Sir Nukesalot!! ", "soldier"],
		["Giant  Burst-Fire   Demo", "demoman"],
		["Major League", "scout"],
		["ÜberMedic", "medic"],
		["Pyro über alles", "pyro"],
		["日本語 Heavy", "heavy"],
		// Longer than TF2's 31 bytes: both sides cut at the same byte.
		["Giant Rapid Fire Soldier With A Very Long Name", "soldier"],
		["Aaaaaaaaaaaaaaaaaaaaaaaaaaaaa ü tail", "spy"],
		["1234 Robots", "engineer"],
	];
	for (const [name, robotClass] of edges) {
		cases.set(name, { class: robotClass, name });
	}
	return [...cases.values()];
}

/** Unix times whose UTC month and day JavaScript's calendar gives. */
function utcDateCases(): number[] {
	const days = [
		"1970-01-01",
		"1970-12-31",
		"1996-08-24",
		"1999-12-31",
		"2000-02-28",
		"2000-02-29",
		"2000-03-01",
		"2004-02-29",
		"2023-02-28",
		"2023-03-01",
		"2024-02-29",
		"2024-08-23",
		"2024-08-25",
		"2024-12-31",
		"2025-01-01",
		"2026-08-24",
		"2026-11-29",
		"2026-12-01",
		"2028-02-29",
		"2037-12-31",
	];
	const times: number[] = [];
	for (const day of days) {
		const start = Date.parse(`${day}T00:00:00Z`) / 1000;
		times.push(start, start + 43_200, start + 86_399);
	}
	// The last second a 32-bit time can hold.
	times.push(2_147_483_647);
	return times;
}

interface WaveParCase {
	enemies: number;
	par: number;
	popfile: string;
	squad: number;
	wave: number;
}

/**
 * Pars game-data gives, for the plugin to match: every wave of a few
 * popfiles at three squad sizes, a Bot Multiplier's extra robots, and a
 * popfile the tool never saw. The scale is worked out as the plugin does,
 * from the enemy count TF2 shows.
 */
function waveParCases(): WaveParCase[] {
	const cases: WaveParCase[] = [];
	const popfiles = [
		"mvm_decoy",
		"mvm_coaltown_advanced",
		"mvm_mannworks_advanced",
		"mvm_rottenburg_advanced2",
		"mvm_bigrock_advanced2",
	];
	for (const popfile of popfiles) {
		const plans = MVM_WAVE_PLANS[popfile] ?? [];
		plans.forEach((plan, index) => {
			for (const squad of [1, 4, 6, 10]) {
				cases.push({
					enemies: 0,
					par: wavePar(plan, index + 1, squad),
					popfile,
					squad,
					wave: index + 1,
				});
			}
			if (plan.robots > 0) {
				const enemies = plan.robots * 3 + plan.fixedRobots;
				const scale = (enemies - plan.fixedRobots) / plan.robots;
				cases.push({
					enemies,
					par: wavePar(plan, index + 1, 3, scale),
					popfile,
					squad: 3,
					wave: index + 1,
				});
			}
		});
	}
	for (const enemies of [0, 12, 60, 240]) {
		cases.push({
			enemies,
			par: wavePar(fallbackPlan(enemies), 2, 5),
			popfile: "not_a_popfile",
			squad: 5,
			wave: 2,
		});
	}
	return cases;
}

export function fixturesText(): string {
	const lines = ['"renown_test_fixtures"', "{", '\t"robot_ids"', "\t{"];
	robotIdCases().forEach((entry, index) => {
		lines.push(
			`\t\t"${index}"`,
			"\t\t{",
			`\t\t\t"name"\t${kvString(entry.name)}`,
			`\t\t\t"class"\t${kvString(entry.class)}`,
			`\t\t\t"id"\t${kvString(robotIdFromName(entry.name, entry.class))}`,
			"\t\t}"
		);
	});
	// Bounty contracts filter on robotGameId: the plugin must report that id
	// for every named robot, or those bounties never move.
	lines.push("\t}", '\t"bounty_ids"', "\t{");
	rosterCases().forEach((entry, index) => {
		lines.push(
			`\t\t"${index}"`,
			"\t\t{",
			`\t\t\t"name"\t${kvString(entry.name)}`,
			`\t\t\t"class"\t${kvString(entry.class)}`,
			`\t\t\t"id"\t${kvString(robotGameId(entry.name))}`,
			"\t\t}"
		);
	});
	lines.push("\t}", '\t"utc_dates"', "\t{");
	for (const time of utcDateCases()) {
		const date = new Date(time * 1000);
		lines.push(
			`\t\t"${time}"\t"${date.getUTCMonth() + 1}-${date.getUTCDate()}"`
		);
	}
	lines.push("\t}", '\t"casual_xp"', "\t{");
	for (let level = 1; level <= 150; level++) {
		lines.push(`\t\t"${level}"\t"${casualXpRequiredForLevel(level)}"`);
	}
	lines.push("\t}", '\t"modifiers"', "\t{");
	for (const modifier of MODIFIERS) {
		lines.push(`\t\t${kvString(modifier.id)}\t${kvString(modifier.label)}`);
	}
	// Held modifiers: offered nowhere, and the plugin must not claim to run them.
	lines.push("\t}", '\t"held_modifiers"', "\t{");
	for (const modifier of HELD_MODIFIERS) {
		lines.push(`\t\t${kvString(modifier.id)}\t${kvString(modifier.label)}`);
	}
	lines.push("\t}", '\t"wave_pars"', "\t{");
	waveParCases().forEach((entry, index) => {
		lines.push(
			`\t\t"${index}"`,
			"\t\t{",
			`\t\t\t"popfile"\t${kvString(entry.popfile)}`,
			`\t\t\t"wave"\t"${entry.wave}"`,
			`\t\t\t"squad"\t"${entry.squad}"`,
			`\t\t\t"enemies"\t"${entry.enemies}"`,
			`\t\t\t"par"\t"${entry.par}"`,
			"\t\t}"
		);
	});
	lines.push("\t}");
	// Gauntlet: its perks, the offer roll, run rules, playlists and stats.
	lines.push(...gauntletFixtureLines(kvString));
	// Robot heads: drop chances, pickup time, event and sack limit.
	lines.push(...headFixtureLines(kvString));
	// Weapon looks: the gold items, sheens and the killstreak tier.
	lines.push(...weaponLookFixtureLines(kvString));
	// MvM stats: the keys the plugin sends and a run's scoreboard takes.
	lines.push(...mvmStatFixtureLines(kvString));
	// Seats: how long a merc who drops out keeps theirs (shorthanded.inc).
	lines.push(
		'\t"seats"',
		"\t{",
		`\t\t"reconnect_grace"\t"${RECONNECT_GRACE_SECONDS}"`,
		"\t}"
	);
	lines.push("}", "");
	return lines.join("\n");
}
