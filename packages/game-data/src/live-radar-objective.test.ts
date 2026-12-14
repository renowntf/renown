import { describe, expect, test } from "bun:test";

import { parseLiveRadar } from "./live-radar";
import {
	parseRadarObjective,
	RADAR_GOAL_NAMES,
	radarObjectiveWords,
} from "./live-radar-objective";

// The objective on the radar: Attack on Teufort's cart, track and points,
// and Renown's own goals (Escort, Raid, extraction).

const BASE = {
	at: "2026-12-14T10:00:01.000Z",
	mapId: "pl_upward",
	players: [],
};

describe("live radar objective", () => {
	test("reads the payload cart, its track and the checkpoints", () => {
		const radar = parseLiveRadar({
			...BASE,
			cart: { progress: 0.42, pushers: 3, x: 100, y: -20 },
			objective: "payload",
			points: [
				{ index: 0, owner: "blu", x: 10, y: 10 },
				{ index: 1, owner: "none", x: 20, y: 20 },
				{ index: -1, owner: "red", x: 0, y: 0 },
				{ index: 2, owner: "red", x: "far", y: 0 },
			],
			track: [
				{ x: 0, y: 0 },
				{ x: 50, y: 0 },
				{ x: "far", y: 0 },
				{ x: 100, y: 40 },
			],
		});
		expect(radar?.objective).toBe("payload");
		expect(radar?.cart).toEqual({ progress: 0.42, pushers: 3, x: 100, y: -20 });
		expect(radar?.points).toEqual([
			{ index: 0, owner: "blu", x: 10, y: 10 },
			{ index: 1, owner: null, x: 20, y: 20 },
		]);
		expect(radar?.track).toEqual([
			{ x: 0, y: 0 },
			{ x: 50, y: 0 },
			{ x: 100, y: 40 },
		]);
	});

	test("clamps the cart's progress and drops pushers it cannot count", () => {
		expect(
			parseRadarObjective({ cart: { progress: 7, pushers: -1, x: 1, y: 2 } })
		).toEqual({ cart: { progress: 1, x: 1, y: 2 } });
		expect(parseRadarObjective({ cart: { progress: 0.5 } })).toEqual({
			cart: null,
		});
		expect(parseRadarObjective({ cart: null })).toEqual({ cart: null });
	});

	test("a report from an older game server holds no objective at all", () => {
		const radar = parseLiveRadar(BASE);
		expect(radar).toEqual({ ...BASE });
		expect(parseRadarObjective({ objective: "soccer" })).toEqual({});
	});

	test("a track of one spot draws nothing", () => {
		expect(parseRadarObjective({ track: [{ x: 0, y: 0 }] })).toEqual({});
	});

	test("reads Renown's goals and drops the ones it cannot place", () => {
		expect(
			parseRadarObjective({
				goals: [
					{
						down: true,
						health: 90,
						kind: "civilian",
						maxHealth: 125,
						x: 1,
						y: 2,
					},
					{ kind: "drop", progress: 0.3, x: 5, y: 6 },
					{ kind: "raid", label: "B", progress: 2, x: 7, y: 8 },
					{ kind: "raid", label: "Z", x: 7, y: 8 },
					{ kind: "extract", x: 9, y: 9 },
					{ kind: "bomb", x: 0, y: 0 },
					{ kind: "courier", x: "far", y: 0 },
				],
			}).goals
		).toEqual([
			{ down: true, health: 90, kind: "civilian", maxHealth: 125, x: 1, y: 2 },
			{ kind: "drop", progress: 0.3, x: 5, y: 6 },
			{ kind: "raid", label: "B", progress: 1, x: 7, y: 8 },
			{ kind: "raid", x: 7, y: 8 },
			{ kind: "extract", x: 9, y: 9 },
		]);
	});

	test("the words follow the objective, and Mann vs. Machine keeps its own", () => {
		expect(radarObjectiveWords(undefined)).toEqual({
			carried: "Bomb",
			drop: "Hatch",
			point: "Control point",
		});
		expect(radarObjectiveWords("payload").point).toBe("Checkpoint");
		expect(radarObjectiveWords("payload").drop).not.toBe("Hatch");
		expect(radarObjectiveWords("koth").point).toBe("Hill");
		expect(radarObjectiveWords("intel")).toEqual({
			carried: "Intel",
			drop: "Capture zone",
			point: "Control point",
		});
		expect(RADAR_GOAL_NAMES.extract).toBe("Teleporter");
		expect(RADAR_GOAL_NAMES.civilian).toBe("Civilian");
	});
});
