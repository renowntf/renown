import { describe, expect, test } from "bun:test";

import {
	CONTRACT_ROTATION_DAILY_COUNT,
	CONTRACT_ROTATION_DAILY_POOL,
	CONTRACT_ROTATION_STAT_KEYS,
	CONTRACT_ROTATION_WEEKLY_MAX,
	CONTRACT_ROTATION_WEEKLY_MIN,
	CONTRACT_ROTATION_WEEKLY_POOL,
	dailyOrderIds,
	DEFAULT_STATS,
	MVM_MISSIONS,
	parseRotationContractId,
	rotationContract,
	rotationCredit,
	rotationDayKey,
	rotationRerollId,
	rotationResets,
	rotationStatDeltas,
	rotationWeekKey,
	weeklyOperationIds,
} from "../src/index";

// Example dates only. 2026-11-30 is a Monday; 2026-12-01 a Tuesday.
const MONDAY_NOON = Date.parse("2026-11-30T12:00:00.000Z");
const MONDAY_LATE = Date.parse("2026-11-30T23:59:59.000Z");
const TUESDAY_START = Date.parse("2026-12-01T00:00:00.000Z");

describe("days and weeks", () => {
	test("the day key turns at 00:00 UTC", () => {
		expect(rotationDayKey(MONDAY_NOON)).toBe("2026-11-30");
		expect(rotationDayKey(MONDAY_LATE)).toBe("2026-11-30");
		expect(rotationDayKey(TUESDAY_START)).toBe("2026-12-01");
	});

	test("the week turns on Tuesday 00:00 UTC", () => {
		expect(rotationWeekKey(MONDAY_LATE)).toBe("2026-11-24");
		expect(rotationWeekKey(TUESDAY_START)).toBe("2026-12-01");
		expect(rotationWeekKey(Date.parse("2026-12-07T23:00:00.000Z"))).toBe(
			"2026-12-01"
		);
	});

	test("the next resets", () => {
		expect(rotationResets(MONDAY_NOON)).toEqual({
			daily: "2026-12-01T00:00:00.000Z",
			weekly: "2026-12-01T00:00:00.000Z",
		});
		expect(rotationResets(TUESDAY_START)).toEqual({
			daily: "2026-12-02T00:00:00.000Z",
			weekly: "2026-12-08T00:00:00.000Z",
		});
	});
});

describe("picks", () => {
	test("the same day gives the same orders, a new day new ones", () => {
		const monday = dailyOrderIds(rotationDayKey(MONDAY_NOON));
		expect(dailyOrderIds(rotationDayKey(MONDAY_LATE))).toEqual(monday);
		expect(monday).toHaveLength(CONTRACT_ROTATION_DAILY_COUNT);
		expect(new Set(monday).size).toBe(CONTRACT_ROTATION_DAILY_COUNT);
		const tuesday = dailyOrderIds(rotationDayKey(TUESDAY_START));
		expect(tuesday).not.toEqual(monday);
		for (const id of tuesday) {
			expect(id.startsWith("daily-2026-12-01-")).toBe(true);
		}
	});

	test("orders differ from day to day over a month", () => {
		const days = new Set<string>();
		for (let day = 0; day < 30; day++) {
			const key = rotationDayKey(MONDAY_NOON + day * 86_400_000);
			days.add(
				dailyOrderIds(key)
					.map((id) => parseRotationContractId(id)?.templateKey)
					.join()
			);
		}
		expect(days.size).toBeGreaterThan(20);
	});

	test("the week has five to seven operations, new on Tuesday", () => {
		const before = weeklyOperationIds(rotationWeekKey(MONDAY_LATE));
		const after = weeklyOperationIds(rotationWeekKey(TUESDAY_START));
		for (const board of [before, after]) {
			expect(board.length).toBeGreaterThanOrEqual(CONTRACT_ROTATION_WEEKLY_MIN);
			expect(board.length).toBeLessThanOrEqual(CONTRACT_ROTATION_WEEKLY_MAX);
		}
		expect(after).not.toEqual(before);
		expect(weeklyOperationIds("2026-11-24")).toEqual(before);
	});

	test("a contract builds the same from its id alone", () => {
		for (const id of [
			...dailyOrderIds("2026-11-30"),
			...weeklyOperationIds("2026-11-24"),
		]) {
			const contract = rotationContract(id);
			expect(contract).not.toBeNull();
			expect(rotationContract(id)).toEqual(contract);
			expect(contract?.goal).toBeGreaterThan(0);
			expect(contract?.description.length).toBeGreaterThan(0);
			if (contract?.scope === "map") {
				expect(contract.mapId).toMatch(/^mvm_/);
			}
			if (contract?.scope === "mission") {
				const mission = MVM_MISSIONS.find(
					(entry) => entry.id === contract.missionId
				);
				expect(mission?.mapId).toBe(contract.mapId ?? "");
			}
		}
	});

	test("ids that are not contracts build nothing", () => {
		expect(rotationContract("daily-2026-11-30-nothing")).toBeNull();
		expect(rotationContract("daily-2026-02-30-giants")).toBeNull();
		// A week starts on a Tuesday.
		expect(rotationContract("weekly-2026-11-30-giants")).toBeNull();
		expect(rotationContract("bounty-giant-soldier")).toBeNull();
	});

	test("a reroll brings a kind not on the board, with a new id", () => {
		const board = dailyOrderIds("2026-11-30");
		const taken = board.map((id) => parseRotationContractId(id)?.templateKey);
		const first = rotationRerollId("daily", "2026-11-30", board, 1);
		expect(first).toMatch(/^daily-2026-11-30-r1-[a-z]+$/);
		expect(taken).not.toContain(
			parseRotationContractId(first ?? "")?.templateKey
		);
		expect(rotationContract(first ?? "")).not.toBeNull();
		expect(rotationRerollId("daily", "2026-11-30", board, 1)).toBe(first);
		expect(rotationRerollId("daily", "2026-11-30", board, 0)).toBeNull();
		const everything = CONTRACT_ROTATION_WEEKLY_POOL.map(
			(template) => `weekly-2026-11-24-${template.key}`
		);
		expect(rotationRerollId("weekly", "2026-11-24", everything, 1)).toBeNull();
	});
});

describe("stats", () => {
	test("every stat the rotation reads is one a game server reports", () => {
		const reported = new Set(Object.keys(DEFAULT_STATS));
		for (const key of CONTRACT_ROTATION_STAT_KEYS) {
			expect(reported.has(key)).toBe(true);
		}
		for (const template of [
			...CONTRACT_ROTATION_DAILY_POOL,
			...CONTRACT_ROTATION_WEEKLY_POOL,
		]) {
			expect(CONTRACT_ROTATION_STAT_KEYS).toContain(template.statKey);
			expect(template.key).toMatch(/^[a-z]+$/);
		}
	});

	test("deltas between two syncs, never below zero, none without a baseline", () => {
		expect(rotationStatDeltas(null, { giantsKilled: 9 })).toEqual({});
		expect(
			rotationStatDeltas(
				{ giantsKilled: 4, robotsKilled: 50, tanksDestroyed: 3 },
				{ giantsKilled: 6, kills: 99, robotsKilled: 40, tanksDestroyed: 3 }
			)
		).toEqual({ giantsKilled: 2 });
	});

	test("map and mission orders count only in their place", () => {
		const deltas = { creditsCollected: 500, missionsCompleted: 1 };
		const onMap = {
			mapId: "mvm_bigrock",
			missionId: null,
			scope: "map" as const,
			statKey: "creditsCollected" as const,
		};
		expect(
			rotationCredit(onMap, deltas, { mapId: "mvm_bigrock", missionId: null })
		).toBe(500);
		expect(
			rotationCredit(onMap, deltas, { mapId: "mvm_decoy", missionId: null })
		).toBe(0);
		expect(
			rotationCredit(onMap, deltas, { mapId: null, missionId: null })
		).toBe(0);
		const inMission = {
			mapId: "mvm_decoy",
			missionId: "mvm_decoy_advanced",
			scope: "mission" as const,
			statKey: "missionsCompleted" as const,
		};
		expect(
			rotationCredit(inMission, deltas, {
				mapId: "mvm_decoy",
				missionId: "mvm_decoy_advanced",
			})
		).toBe(1);
		expect(
			rotationCredit(inMission, deltas, {
				mapId: "mvm_decoy",
				missionId: "mvm_decoy",
			})
		).toBe(0);
	});
});
