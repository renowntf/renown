import { describe, expect, test } from "bun:test";

import {
	MVM_MISSIONS,
	MVM_ROBOT_BOUNTIES,
	BOSS_HEALTH,
	BOUNTY_POINTS,
	bountyContractRows,
	kindOn,
	MVM_ROBOTS,
	ROBOT_DESTROYED_EVENT,
	robotGameId,
	robotsOfMission,
	waveList,
} from "../src/index";

describe("robot roster", () => {
	test("every robot has a unique id, an icon and at least one mission", () => {
		const ids = new Set(MVM_ROBOTS.map((robot) => robot.id));
		expect(ids.size).toBe(MVM_ROBOTS.length);
		for (const robot of MVM_ROBOTS) {
			expect(robot.icon).toMatch(/^[a-z0-9_]+$/);
			expect(robot.missions.length).toBeGreaterThan(0);
			for (const sighting of robot.missions) {
				const mission = MVM_MISSIONS.find((m) => m.id === sighting.missionId);
				expect(mission).toBeDefined();
				for (const wave of sighting.waves) {
					expect(wave).toBeGreaterThanOrEqual(1);
					expect(wave).toBeLessThanOrEqual(mission?.waves ?? 0);
				}
			}
		}
	});

	test("the named bosses of the stock missions are there", () => {
		const bosses = MVM_ROBOTS.filter((robot) => robot.kind === "boss").map(
			(robot) => robot.name
		);
		expect(bosses).toContain("Captain Punch");
		expect(bosses).toContain("Sergeant Crits");
		expect(bosses).toContain("Major Bomber");
		expect(bosses).toContain("Sir Nukesalot");
	});

	test("every stock mission sends robots", () => {
		for (const mission of MVM_MISSIONS) {
			expect(robotsOfMission(mission.id).length).toBeGreaterThan(0);
		}
	});
});

describe("robot bounties", () => {
	test("each bounty names a robot of its own mission and filters on its name", () => {
		const ids = new Set(MVM_ROBOT_BOUNTIES.map((entry) => entry.id));
		expect(ids.size).toBe(MVM_ROBOT_BOUNTIES.length);
		for (const entry of MVM_ROBOT_BOUNTIES) {
			const robot = MVM_ROBOTS.find((r) => r.id === entry.robotId);
			expect(robot).toBeDefined();
			expect(entry.event).toBe(ROBOT_DESTROYED_EVENT);
			expect(entry.filters.robot).toBe(robotGameId(robot?.name ?? ""));
			expect(entry.goal).toBe(BOUNTY_POINTS);
			expect(entry.points * entry.kills).toBeGreaterThanOrEqual(BOUNTY_POINTS);
			expect(entry.objectives.length).toBeGreaterThan(0);
			expect(entry.objectives.length).toBeLessThanOrEqual(2);
			for (const objective of entry.objectives) {
				expect(objective.filters.robot).toBe(entry.filters.robot);
				expect(objective.id.startsWith(entry.id)).toBeTrue();
			}
			const rows = bountyContractRows(entry);
			expect(
				rows.slice(1).every((row) => "parent" in row && row.parent === entry.id)
			).toBeTrue();
			expect(
				robot?.missions.some((m) => m.missionId === entry.mission)
			).toBeTrue();
			expect(entry.goal).toBeGreaterThan(0);
			expect(entry.description).not.toContain("—");
		}
	});

	test("every stock mission has a headliner bounty", () => {
		for (const mission of MVM_MISSIONS) {
			expect(
				MVM_ROBOT_BOUNTIES.some(
					(entry) => entry.mission === mission.id && entry.tier === "headliner"
				)
			).toBeTrue();
		}
	});

	test("a bounty asks for the kills its CP goal takes, no more", () => {
		const off = MVM_ROBOT_BOUNTIES.filter(
			(entry) =>
				entry.points * entry.kills < BOUNTY_POINTS ||
				entry.points * (entry.kills - 1) >= BOUNTY_POINTS ||
				!entry.title.includes(` ${entry.kills} `)
		).map((entry) => `${entry.id}: ${entry.title}, ${entry.points} CP`);
		expect(off).toEqual([]);
	});

	test("only a robot with a name of its own walks in alone", () => {
		for (const entry of MVM_ROBOT_BOUNTIES) {
			const alone = entry.title.endsWith(" times");
			expect(entry.description.includes("It walks in")).toBe(alone);
			expect(entry.description.includes("They walk in")).toBe(!alone);
		}
	});

	test("a bounty takes down a boss only where the mission gives it a boss's health", () => {
		for (const entry of MVM_ROBOT_BOUNTIES) {
			const robot = MVM_ROBOTS.find((r) => r.id === entry.robotId);
			const sighting = robot?.missions.find(
				(m) => m.missionId === entry.mission
			);
			if (!(robot && sighting)) {
				throw new Error(`${entry.id}: no robot or sighting`);
			}
			const boss = sighting.health >= BOSS_HEALTH && robot.kind === "boss";
			expect(entry.title.startsWith("Take down")).toBe(boss);
		}
	});

	test("a name is a boss where its usual spawn has a boss's health, a giant where not", () => {
		const crits = MVM_ROBOTS.find((robot) => robot.id === "major-crits");
		const sightingOn = (missionId: string) =>
			crits?.missions.find((m) => m.missionId === missionId);
		const giantOn = sightingOn("mvm_mannhattan_advanced1");
		if (!(crits && giantOn)) {
			throw new Error("no Major Crits on Empire Escalation");
		}
		// Two of its three spawns are 4,000 giants: its usual kind is giant.
		expect(crits.kind).toBe("giant");
		expect(giantOn.health).toBeLessThan(BOSS_HEALTH);
		expect(kindOn(crits, giantOn)).toBe("giant");
		const bossOn = crits.missions.find((m) => m.health >= BOSS_HEALTH);
		expect(bossOn && kindOn(crits, bossOn)).toBe("boss");
	});

	test("wave lists read as words", () => {
		expect(waveList([3])).toBe("wave 3");
		expect(waveList([2, 6])).toBe("waves 2 and 6");
		expect(waveList([1, 3, 6])).toBe("waves 1, 3 and 6");
	});
});
