import { describe, expect, test } from "bun:test";
import { MVM_MISSIONS } from "@renown/game-data";

import { monthlyReportOf, monthToReport } from "./monthly-report";

// Example runs only.

function missionOf(index: number) {
	const mission = MVM_MISSIONS[index];
	if (!mission) {
		throw new Error("The catalog has fewer missions than this test needs");
	}
	return {
		map: mission.mapId,
		missionId: mission.popfile.toLowerCase().replaceAll(/[^a-z0-9_-]/g, "-"),
		name: mission.name,
		waves: mission.waves,
	};
}

const first = missionOf(0);
const second = missionOf(1);

function run(fields: Record<string, unknown>) {
	return {
		completed: false,
		durationSeconds: 0,
		map: first.map,
		missionId: first.missionId,
		playlistId: null,
		wave: 0,
		...fields,
	};
}

describe("the month a report is about", () => {
	test("is the one that just ended, for the first week of the next", () => {
		const month = monthToReport(new Date("2027-01-01T00:00:00.000Z"));
		expect(month).toEqual({
			from: new Date("2026-12-01T00:00:00.000Z"),
			key: "2026-12",
			label: "December 2026",
			to: new Date("2027-01-01T00:00:00.000Z"),
		});
		expect(monthToReport(new Date("2027-01-07T23:59:59.000Z"))?.key).toBe(
			"2026-12"
		);
		expect(monthToReport(new Date("2027-01-08T00:00:00.000Z"))).toBeNull();
	});
});

describe("the numbers of a month", () => {
	test("add up the merc's own runs", () => {
		const { activity } = monthlyReportOf(
			[
				run({
					completed: true,
					durationSeconds: 3600,
					robots: 200,
					scoreboard: { giantsKilled: 4, tanksDestroyed: 1 },
					wave: 6,
				}),
				// Joined late: only the waves they cleared count.
				run({ robots: 50, wave: 5, wavesCompleted: [3, 4] }),
				// An older plugin tells where the run ended: on wave 3.
				run({ durationSeconds: 3600, robots: 10, wave: 3 }),
			],
			"November 2026"
		);
		expect(activity).toEqual({
			giantsDestroyed: 4,
			hoursPlayed: 2,
			missionsCleared: 1,
			missionsPlayed: 3,
			robotsDestroyed: 260,
			tanksDestroyed: 1,
			wavesCleared: 10,
		});
	});

	test("count every wave a Gauntlet or Expedition merc survived", () => {
		const { activity } = monthlyReportOf(
			[
				run({ mode: "expedition", playlistId: "gauntlet", wave: 5 }),
				run({ mode: "expedition", wave: 1 }),
			],
			"November 2026"
		);
		expect(activity.wavesCleared).toBe(6);
	});

	test("leave out what no run counted", () => {
		const report = monthlyReportOf([run({ robots: 5 })], "November 2026");
		expect(report.activity).not.toHaveProperty("giantsDestroyed");
		expect(report.activity).not.toHaveProperty("tanksDestroyed");
		expect(report.activity).not.toHaveProperty("hoursPlayed");
		expect(report.bestRun).toBeNull();
		expect(report.mostPlayedClass).toBeNull();
		expect(report).not.toHaveProperty("xp");
	});

	test("the best run is the clear with the least time per wave", () => {
		const { bestRun } = monthlyReportOf(
			[
				run({ completed: true, durationSeconds: first.waves * 200 }),
				run({
					completed: true,
					durationSeconds: second.waves * 150,
					map: second.map,
					missionId: second.missionId,
				}),
				// Neither a late start, a loss nor an unknown mission compares.
				run({ completed: true, durationSeconds: 60, playlistId: "blitz" }),
				run({ durationSeconds: 60 }),
				run({ completed: true, durationSeconds: 60, missionId: "unknown" }),
			],
			"November 2026"
		);
		expect(bestRun?.missionName).toBe(second.name);
		expect(bestRun?.seconds).toBe(second.waves * 150);
	});

	test("the most played class goes by time", () => {
		const { mostPlayedClass } = monthlyReportOf(
			[
				run({ classId: "medic", durationSeconds: 900 }),
				run({ classId: "scout", durationSeconds: 200 }),
				run({ classId: "scout", durationSeconds: 100 }),
			],
			"November 2026"
		);
		expect(mostPlayedClass).toEqual({ classId: "medic", share: 0.75 });
	});
});
