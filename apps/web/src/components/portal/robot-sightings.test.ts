import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";

import type { MvmRobotDefinition, MvmRobotSighting } from "@renown/game-data";
import { MVM_ROBOTS, robotById } from "@renown/game-data";

import { robotHealthText, sightingText, waveBar } from "./robot-sightings";

const ROBOT_ICONS = join(
	import.meta.dir,
	"..",
	"..",
	"..",
	"public",
	"assets",
	"renown",
	"robots"
);

const ROW: MvmRobotSighting = {
	count: 12,
	health: 3300,
	icon: "demo",
	missionId: "mvm_decoy",
	waves: [2, 6],
};

const ROBOT: MvmRobotDefinition = {
	className: "Demoman",
	health: 3300,
	icon: "demo",
	id: "test-demo",
	kind: "giant",
	loadout: null,
	missions: [ROW],
	name: "Test Demo",
};

describe("the robot file's words for health and missions", () => {
	test("a count that stops reads as a number", () => {
		expect(sightingText(ROBOT, ROW)).toBe("About 12, waves 2 and 6");
		expect(sightingText(ROBOT, { ...ROW, count: 1, waves: [3] })).toBe(
			"One, wave 3"
		);
	});

	test("spawns that never stop are said, not counted", () => {
		expect(sightingText(ROBOT, { ...ROW, support: true })).toBe(
			"About 12 and endless support, waves 2 and 6"
		);
		expect(sightingText(ROBOT, { ...ROW, count: 0, support: true })).toBe(
			"Endless support, waves 2 and 6"
		);
	});

	test("a mission that gives it less health says so", () => {
		expect(sightingText(ROBOT, { ...ROW, health: 3000 })).toBe(
			"About 12, waves 2 and 6, 3,000 health"
		);
		const varied = { ...ROBOT, missions: [ROW, { ...ROW, health: 3000 }] };
		expect(robotHealthText(ROBOT)).toBe("3,300");
		expect(robotHealthText(varied)).toBe("Up to 3,300");
		expect(robotHealthText({ ...ROBOT, health: 0 })).toBe("Varies");
	});

	test("the roster's Chief Blast Soldier has less on Big Apple Barricade", () => {
		const chief = robotById("chief-blast-soldier");
		const row = chief?.missions.find((m) => m.missionId === "mvm_mannhattan");
		if (!(chief && row)) {
			throw new Error("no Chief Blast Soldier on mvm_mannhattan");
		}
		expect(robotHealthText(chief)).toBe("Up to 58,000");
		expect(sightingText(chief, row)).toContain("35,000 health");
	});

	test("the Giant Heal-On-Kill Heavy reads as a 5,500 giant, up to its 60,000 Chief", () => {
		const heavy = robotById("giant-heal-on-kill-heavy");
		const row = heavy?.missions.find(
			(m) => m.missionId === "mvm_mannhattan_advanced1"
		);
		if (!(heavy && row)) {
			throw new Error("no Giant Heal-On-Kill Heavy on Empire Escalation");
		}
		expect(robotHealthText(heavy)).toBe("5,500, up to 60,000");
		expect(sightingText(heavy, row)).toBe(
			"About 5, wave 6, 5,500 health, up to 60,000"
		);
	});
});

describe("the Contracts wave bar", () => {
	const tileOf = (missionId: string, robotId: string) => {
		const tile = waveBar(missionId).find((t) => t.robot.id === robotId);
		if (!tile) {
			throw new Error(`no ${robotId} on ${missionId}`);
		}
		return tile;
	};

	test("a robot that only comes endlessly sits in the support part, uncounted", () => {
		const spy = tileOf("mvm_decoy", "spy");
		expect(spy.robot.kind).toBe("robot");
		expect(spy.kind).toBe("support");
		expect(spy.count).toBeNull();
		expect(spy.title).toBe("Spy · Endless support, waves 3, 4 and 6");
		const bar = waveBar("mvm_decoy");
		const firstSupport = bar.findIndex((t) => t.kind === "support");
		expect(firstSupport).toBeGreaterThan(0);
		expect(bar.slice(firstSupport).every((t) => t.kind === "support")).toBe(
			true
		);
	});

	test("a counted robot keeps its kind and its number", () => {
		const heavy = tileOf("mvm_decoy", "heavy");
		expect(heavy.kind).toBe("robot");
		expect(heavy.count).toBe(heavy.sighting.count);
	});

	test("each tile draws the icon its mission gives it", () => {
		const champ = tileOf("mvm_decoy_intermediate2", "heavyweight-champ");
		expect(champ.robot.icon).toBe("heavy_champ");
		expect(champ.icon).toBe("heavy_gru");
	});

	test("every icon the roster uses has its PNG", () => {
		const icons = new Set(
			MVM_ROBOTS.flatMap((robot) => [
				robot.icon,
				...robot.missions.map((m) => m.icon),
			])
		);
		const missing = [...icons].filter(
			(icon) => !existsSync(join(ROBOT_ICONS, `${icon}.png`))
		);
		// Export them with tools/robot-icons.py.
		expect(missing).toEqual([]);
	});
});
