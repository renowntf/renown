import { describe, expect, test } from "bun:test";
import {
	movePlayerMission,
	newPlayerMission,
	newPlayerMissionSquad,
	PLAYER_MISSION_LIMITS,
	PLAYER_MISSION_ROBOTS,
	PLAYER_MISSION_TANK,
	type PlayerMission,
	type PlayerMissionSquad,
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
	entrancesLost,
	moveSquad,
	moveWave,
	putMap,
	putSquad,
	putWave,
	removeSquad,
	removeWave,
	swapRobot,
	typedNumber,
	typedTogether,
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

describe("Undo", () => {
	const three = mission(wave("scout", "pyro", "spy"), wave("heavy"));
	const [first] = three.waves as [PlayerMissionWave];
	const pyro = first.squads[1] as PlayerMissionSquad;
	const left = { at: 0, wave: removeSquad(first, 1), waves: 2 };
	const without = changeWave(three, 0, () => left.wave);

	test("puts the squad back and keeps what was changed since", () => {
		const since = { ...addWave(without), title: "Typed since" };
		expect(robotsOf(putSquad(since, left, 1, pyro))).toEqual([
			"scout+pyro+spy",
			"heavy",
			"",
		]);
		const edited = changeWave(without, 0, (now) =>
			changeSquad(now, 0, { count: 40 })
		);
		const back = putSquad(edited, left, 1, pyro);
		expect(robotsOf(back)[0]).toBe("scout+pyro+spy");
		expect(back.waves[0]?.squads[0]?.count).toBe(40);
	});

	test("follows a wave that moved, and gives up on one that went", () => {
		expect(robotsOf(putSquad(moveWave(without, 0, 1), left, 1, pyro))).toEqual([
			"heavy",
			"scout+pyro+spy",
		]);
		const gone = removeWave(without, 0);
		expect(putSquad(gone, left, 1, pyro)).toBe(gone);
	});

	test("two squads removed both come back", () => {
		const second = { at: 0, wave: removeSquad(left.wave, 1), waves: 2 };
		const spy = left.wave.squads[1] as PlayerMissionSquad;
		const one = changeWave(without, 0, () => second.wave);
		const back = putSquad(putSquad(one, second, 1, spy), left, 1, pyro);
		expect(robotsOf(back)[0]).toBe("scout+pyro+spy");
	});

	test("a full wave takes no squad back, a full mission no wave", () => {
		const full = changeWave(without, 0, (now) => ({
			...now,
			squads: Array.from(
				{ length: PLAYER_MISSION_LIMITS.squads },
				() => scouts
			),
		}));
		expect(putSquad(full, left, 1, pyro)).toBe(full);
		const waves = Array.from({ length: PLAYER_MISSION_LIMITS.waves }, () =>
			wave("scout")
		);
		const long = mission(...waves);
		expect(putWave(long, 0, first)).toBe(long);
	});

	test("a wave comes back at its place, with entrances the map has", () => {
		const flank = { ...scouts, where: "spawnbot_invasion" };
		const old = { currency: 100, squads: [flank] };
		expect(putWave(mission(wave("spy")), 0, old).waves[0]).toEqual(old);
		const other = { ...mission(wave("spy")), map: "mvm_mannworks" };
		const back = putWave(other, 1, {
			currency: 100,
			squads: [{ ...scouts, where: "no_such_entrance" }],
		});
		expect(back.waves[1]?.squads[0]?.where).toBeNull();
		expect(readPlayerMission(back)).toEqual({ value: back });
	});
});

test("another map says how many entrances it takes, and Undo brings them back", () => {
	const flank = { ...scouts, where: "spawnbot_invasion" };
	const made = mission({ currency: 100, squads: [flank, scouts] });
	const map = "mvm_mannworks";
	expect(entrancesLost(made, map)).toBe(1);
	expect(entrancesLost(made, COAL_TOWN)).toBe(0);
	const moved = movePlayerMission(made, map);
	expect(moved.waves[0]?.squads[0]?.where).toBeNull();
	expect(putMap(moved, made)).toEqual(made);
	expect(putMap({ ...addWave(moved), title: "Typed since" }, made)).toEqual({
		...addWave(made),
		title: "Typed since",
	});
	const swapped = changeWave(moved, 0, (now) =>
		changeSquad(now, 0, { robot: "pyro" })
	);
	expect(putMap(swapped, made).waves[0]?.squads[0]?.where).toBeNull();
});

test("a number outside its bounds says which one it was put back to", () => {
	const bounds = { max: 5000, min: 1 };
	expect(typedNumber(9999, bounds)).toEqual({
		bound: "5,000 at most",
		value: 5000,
	});
	expect(typedNumber(0, bounds)).toEqual({ bound: "1 at least", value: 1 });
	expect(typedNumber(5000, bounds)).toEqual({ bound: null, value: 5000 });
	expect(typedNumber(2.6, bounds)).toEqual({ bound: null, value: 3 });
});

test("typing 12 into one number leaves the other as it was", () => {
	const before = { atOnce: 6, batch: 3 };
	expect(typedTogether(before, { atOnce: 1 })).toEqual({ atOnce: 1, batch: 1 });
	expect(typedTogether(before, { atOnce: 12 })).toEqual({
		atOnce: 12,
		batch: 3,
	});
	expect(typedTogether(before, { batch: 22 })).toEqual({
		atOnce: 22,
		batch: 22,
	});
	expect(typedTogether(before, { batch: 2 })).toEqual({ atOnce: 6, batch: 2 });
});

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

test("an emptied number box is the number it had before", () => {
	const bounds = { max: 5000, min: 0 };
	expect(typedNumber(4, bounds, 400)).toEqual({ bound: null, value: 4 });
	expect(typedNumber(Number.NaN, bounds, 400)).toEqual({
		bound: null,
		value: 400,
	});
});
