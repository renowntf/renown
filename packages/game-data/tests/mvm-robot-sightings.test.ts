import { describe, expect, test } from "bun:test";

import { buildRoster } from "../../../tools/robot-roster/build";
import type { MvmRobotLoadout } from "../src/mvm-robots";

// How the roster counts a robot on each mission, on two small popfiles in
// TF2's format: spawns that stop count their TotalCount, spawns that never
// stop (unlimited Support, a support timer) count none and mark the mission
// row as endless support, and each mission row keeps the usual health (and
// the highest, when more) and icon that mission gives the name.

const POPFILES: Record<string, string> = {
	"one.pop": `WaveSchedule
{
	Wave
	{
		WaveSpawn
		{
			TotalCount 10
			TFBot { Class Scout Name "Runner" Health 125 ClassIcon scout }
		}
		WaveSpawn
		{
			TotalCount 27
			Support 1
			TFBot { Class Scout Name "Runner" Health 125 ClassIcon scout }
		}
	}
	Wave
	{
		WaveSpawn
		{
			TotalCount 4
			Support Limited
			TFBot { Class Scout Name "Runner" Health 300 ClassIcon scout }
		}
		WaveSpawn
		{
			TotalCount 50
			Support 1
			TFBot { Class Sniper Name "Lurker" ClassIcon sniper }
		}
	}
	Mission
	{
		Objective Spy
		BeginAtWave 1
		RunForThisManyWaves 2
		TFBot { Class Spy Name "Spook" ClassIcon spy }
	}
}
`,
	"two.pop": `WaveSchedule
{
	Wave
	{
		WaveSpawn
		{
			TotalCount 6
			TFBot { Class Scout Name "Runner" Health 900 ClassIcon scout_fan }
		}
	}
}
`,
};

const LOADOUT: MvmRobotLoadout = {
	held: "primary",
	items: [],
	model: "scout",
	pose: "primary",
	skin: "blu",
};

const roster = buildRoster(
	[
		{ id: "one", popfile: "one" },
		{ id: "two", popfile: "two" },
	],
	(file) => {
		const text = POPFILES[file];
		if (text === undefined) {
			throw new Error(`no ${file}`);
		}
		return text;
	},
	() => LOADOUT
);

function sighting(robotId: string, missionId: string) {
	const found = roster
		.find((row) => row.id === robotId)
		?.missions.find((row) => row.missionId === missionId);
	if (!found) {
		throw new Error(`no ${robotId} on ${missionId}`);
	}
	return found;
}

describe("the roster's mission rows", () => {
	test("spawns that stop count; unlimited Support counts none and is marked", () => {
		const runner = sighting("runner", "one");
		// 10 from wave 1 and 4 from Support Limited; the 27 of Support 1 never
		// stop, so no number is right for them.
		expect(runner.count).toBe(14);
		expect(runner.support).toBe(true);
		expect(runner.waves).toEqual([1, 2]);
	});

	test("a robot that only comes endlessly counts none", () => {
		expect(sighting("lurker", "one")).toMatchObject({
			count: 0,
			support: true,
		});
		expect(sighting("spook", "one")).toMatchObject({
			count: 0,
			support: true,
			waves: [1, 2],
		});
		expect(roster.find((row) => row.id === "spook")?.kind).toBe("support");
	});

	test("a mission row with no endless spawn is not marked", () => {
		expect(sighting("runner", "two").support).toBeUndefined();
	});

	test("each mission keeps the health and icon it gives the name", () => {
		const runner = roster.find((row) => row.id === "runner");
		// 10 come with 125, 4 with 300, 6 with 900: the usual is 125.
		expect(runner).toMatchObject({ health: 125, maxHealth: 900 });
		expect(sighting("runner", "one")).toMatchObject({
			health: 125,
			icon: "scout",
			maxHealth: 300,
		});
		expect(sighting("runner", "two")).toMatchObject({
			health: 900,
			icon: "scout_fan",
		});
		expect(sighting("runner", "two").maxHealth).toBeUndefined();
	});
});
