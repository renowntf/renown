import { describe, expect, test } from "bun:test";

import { liveRadarTopic, newerRadar, parseLiveRadar } from "./live-radar";

// The radar report the board reads from the match answer and the stream.

const REPORT = {
	at: "2026-12-11T10:00:01.000Z",
	mapId: "mvm_coaltown",
	players: [
		{ alive: true, classId: "heavy", id: "7", x: 120, y: -40, yaw: 90 },
		{ alive: false, classId: "nope", id: "9", x: 0, y: 0, yaw: 0 },
		{ alive: true, classId: "scout", id: "", x: 1, y: 1, yaw: 0 },
		{ alive: true, id: "11", x: "far", y: 0, yaw: 0 },
	],
};

describe("live radar", () => {
	test("reads a report and drops the mercs it cannot place", () => {
		const radar = parseLiveRadar(REPORT);
		expect(radar?.mapId).toBe("mvm_coaltown");
		expect(radar?.players).toEqual([
			{ alive: true, classId: "heavy", id: "7", x: 120, y: -40, yaw: 90 },
			{ alive: false, classId: null, id: "9", x: 0, y: 0, yaw: 0 },
		]);
	});

	test("refuses anything that is not a report", () => {
		expect(parseLiveRadar(null)).toBeNull();
		expect(parseLiveRadar({ ...REPORT, at: "soon" })).toBeNull();
		expect(parseLiveRadar({ ...REPORT, mapId: "" })).toBeNull();
		expect(parseLiveRadar({ ...REPORT, players: {} })).toBeNull();
	});

	test("an older report never replaces a newer one", () => {
		const newer = parseLiveRadar(REPORT);
		const older = parseLiveRadar({ ...REPORT, at: "2026-12-11T10:00:00.000Z" });
		expect(newerRadar(newer, older)).toBe(newer);
		expect(newerRadar(older, newer)).toBe(newer);
		expect(newerRadar(null, older)).toBe(older);
		expect(newerRadar(older, null)).toBe(older);
	});

	test("reads the horde, Tanks, the bomb, the hatch and the wave", () => {
		const radar = parseLiveRadar({
			...REPORT,
			bomb: { carrierId: "41", x: 5, y: 6 },
			hatch: { x: -900, y: 1200 },
			players: [
				{
					alive: true,
					bot: true,
					classId: "heavy",
					id: "7",
					team: "red",
					x: 1,
					y: 2,
					yaw: 0,
				},
				{
					alive: true,
					classId: "scout",
					id: "8",
					team: "green",
					x: 1,
					y: 2,
					yaw: 0,
				},
			],
			robots: [
				{
					classId: "heavy",
					giant: true,
					icon: "heavy_gru_giant",
					id: "41",
					x: 5,
					y: 6,
					yaw: 90,
				},
				{
					classId: "nope",
					giant: "yes",
					icon: "../Heavy",
					id: "42",
					x: 7,
					y: 8,
					yaw: 0,
				},
				{ giant: false, id: "", x: 7, y: 8, yaw: 0 },
			],
			tanks: [
				{ health: 1.4, id: "77", x: 0, y: 900 },
				{ id: "78", x: 0, y: 900 },
			],
			wave: 3.7,
		});
		expect(radar?.players).toEqual([
			{
				alive: true,
				bot: true,
				classId: "heavy",
				id: "7",
				team: "red",
				x: 1,
				y: 2,
				yaw: 0,
			},
			{ alive: true, classId: "scout", id: "8", x: 1, y: 2, yaw: 0 },
		]);
		expect(radar?.robots).toEqual([
			{
				classId: "heavy",
				giant: true,
				icon: "heavy_gru_giant",
				id: "41",
				x: 5,
				y: 6,
				yaw: 90,
			},
			{ classId: null, giant: false, id: "42", x: 7, y: 8, yaw: 0 },
		]);
		// An icon that is no file name is dropped, not passed on.
		expect(radar?.robots?.[1] && "icon" in radar.robots[1]).toBe(false);
		expect(radar?.tanks).toEqual([{ health: 1, id: "77", x: 0, y: 900 }]);
		expect(radar?.bomb).toEqual({ carrierId: "41", x: 5, y: 6 });
		expect(radar?.hatch).toEqual({ x: -900, y: 1200 });
		expect(radar?.wave).toBe(3);
		// An older game server sends none of it.
		const older = parseLiveRadar(REPORT);
		expect(older && "robots" in older).toBe(false);
		expect(parseLiveRadar({ ...REPORT, bomb: null })?.bomb).toBeNull();
	});

	test("each server has its own topic", () => {
		expect(liveRadarTopic("ab12")).toBe("live:ab12");
	});
});
