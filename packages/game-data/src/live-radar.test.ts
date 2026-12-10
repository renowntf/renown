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

	test("each server has its own topic", () => {
		expect(liveRadarTopic("ab12")).toBe("live:ab12");
	});
});
