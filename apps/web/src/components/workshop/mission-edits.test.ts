import { describe, expect, test } from "bun:test";
import {
	newPlayerMission,
	newPlayerMissionSquad,
	PLAYER_MISSION_LIMITS,
	PLAYER_MISSION_ROBOTS,
	PLAYER_MISSION_TANK,
	type PlayerMission,
	type PlayerMissionWave,
	readPlayerMission,
} from "@renown/game-data";

import {
	addSquad,
	addWave,
	changeSquad,
	changeWave,
	copySquad,
	copyWave,
	moveSquad,
	moveWave,
	removeSquad,
	removeWave,
	swapRobot,
} from "./mission-edits";

// What the workshop's editor does to a mission: every step gives a mission
// the API takes, and the one before it stays as it was, for Undo.

const COAL_TOWN = "mvm_coaltown";
const scouts = newPlayerMissionSquad("scout");
const wave = (...robots: string[]): PlayerMissionWave => ({
	currency: 500,
	squads: robots.map(newPlayerMissionSquad),
});
const mission = (...waves: PlayerMissionWave[]): PlayerMission => ({
	...newPlayerMission(COAL_TOWN),
	waves,
});
const robotsOf = (made: PlayerMission) =>
	made.waves.map(({ squads }) => squads.map(({ robot }) => robot).join("+"));

describe("the waves", () => {
	test("a new one is empty and pays what the last one pays", () => {
		const made = addWave(mission(wave("scout")));
		expect(made.waves[1]).toEqual({ currency: 500, squads: [] });
		expect(addWave(mission()).waves).toHaveLength(1);
	});

	test("copy, move and remove", () => {
		const made = mission(wave("scout"), wave("pyro"), wave("spy"));
		expect(robotsOf(copyWave(made, 0))).toEqual([
			"scout",
			"scout",
			"pyro",
			"spy",
		]);
		expect(robotsOf(moveWave(made, 0, 1))).toEqual(["pyro", "scout", "spy"]);
		expect(robotsOf(moveWave(made, 2, -1))).toEqual(["scout", "spy", "pyro"]);
		expect(robotsOf(removeWave(made, 1))).toEqual(["scout", "spy"]);
		expect(robotsOf(made)).toEqual(["scout", "pyro", "spy"]);
	});

	test("nothing moves past an end", () => {
		const made = mission(wave("scout"), wave("pyro"));
		expect(moveWave(made, 0, -1)).toBe(made);
		expect(moveWave(made, 1, 1)).toBe(made);
	});

	test("never more than a mission may have", () => {
		const full = mission(
			...Array.from({ length: PLAYER_MISSION_LIMITS.waves }, () =>
				wave("scout")
			)
		);
		expect(addWave(full)).toBe(full);
		expect(copyWave(full, 0)).toBe(full);
	});

	test("a change is made to one wave only", () => {
		const made = mission(wave("scout"), wave("pyro"));
		const paid = changeWave(made, 1, (old) => ({ ...old, currency: 900 }));
		expect(paid.waves.map(({ currency }) => currency)).toEqual([500, 900]);
		expect(paid.waves[0]).toBe(made.waves[0] as PlayerMissionWave);
	});
});

describe("the squads of a wave", () => {
	const names = ({ squads }: PlayerMissionWave) =>
		squads.map(({ robot }) => robot);

	test("add, copy, move and remove", () => {
		const made = addSquad(wave("scout"), "pyro");
		expect(names(made)).toEqual(["scout", "pyro"]);
		expect(names(copySquad(made, 0))).toEqual(["scout", "scout", "pyro"]);
		expect(names(moveSquad(made, 1, -1))).toEqual(["pyro", "scout"]);
		expect(moveSquad(made, 0, -1)).toBe(made);
		expect(names(removeSquad(made, 0))).toEqual(["pyro"]);
	});

	test("never more than a wave may have", () => {
		const full = wave(
			...Array.from({ length: PLAYER_MISSION_LIMITS.squads }, () => "scout")
		);
		expect(addSquad(full, "pyro")).toBe(full);
		expect(copySquad(full, 0)).toBe(full);
	});

	test("no more walk in together than may be on the map", () => {
		const made: PlayerMissionWave = {
			currency: 0,
			squads: [{ ...scouts, atOnce: 6, batch: 3 }],
		};
		expect(changeSquad(made, 0, { batch: 9 }).squads[0]).toMatchObject({
			atOnce: 9,
			batch: 9,
		});
		expect(changeSquad(made, 0, { atOnce: 2 }).squads[0]).toMatchObject({
			atOnce: 2,
			batch: 2,
		});
	});
});

describe("another robot in a squad's place", () => {
	const flank = { ...scouts, count: 30, where: "spawnbot_invasion" };

	test("a robot of the same size takes over the numbers and the entrance", () => {
		expect(swapRobot(flank, "soldier", COAL_TOWN)).toEqual({
			...flank,
			robot: "soldier",
		});
	});

	test("a giant comes alone, and as the squad did", () => {
		const giant = swapRobot(
			{ ...flank, afterLast: true, wait: 40 },
			"giant-soldier",
			COAL_TOWN
		);
		expect(giant).toMatchObject({
			afterLast: true,
			count: 1,
			robot: "giant-soldier",
			wait: 40,
			where: "spawnbot_invasion",
		});
	});

	test("a Tank gets health and leaves the robots' entrance", () => {
		const tank = swapRobot(flank, PLAYER_MISSION_TANK, COAL_TOWN);
		expect(tank.tankHealth).toBeGreaterThan(0);
		expect(tank.where).toBeNull();
		expect(swapRobot(tank, "scout", COAL_TOWN).tankHealth).toBeNull();
	});

	test("the API takes every swap", () => {
		for (const from of ["scout", "giant-soldier", PLAYER_MISSION_TANK]) {
			for (const { id } of PLAYER_MISSION_ROBOTS) {
				const squad = swapRobot(newPlayerMissionSquad(from), id, COAL_TOWN);
				const made = mission({ currency: 0, squads: [squad] });
				expect(readPlayerMission(made), `${from} to ${id}`).toEqual({
					value: made,
				});
			}
		}
	});
});
