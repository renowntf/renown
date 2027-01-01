import { describe, expect, test } from "bun:test";

import { getPortalSnapshot } from "@renown/game-data";

import { clearObjective, missionContractOf } from "./contracts-view-model";

// A mission sheet's objective says what to do, not the mission's name again
// with "clear" after it (#227).
describe("clearObjective", () => {
	test("counts the waves to clear", () => {
		expect(clearObjective(6)).toBe("Clear all 6 waves");
	});

	test("one wave reads as one", () => {
		expect(clearObjective(1)).toBe("Clear its wave");
	});
});

describe("missionContractOf", () => {
	// "Machine Massacre" and "Bone Shaker" are also weekly orders. Their waves
	// stood in for the clear: the board ticked a mission nobody had finished.
	test("every mission is counted by its own clear, never by a weekly order", () => {
		const { missionCatalog, missionContracts } = getPortalSnapshot(
			new Date("2026-12-07T04:00:00Z")
		);
		expect(
			missionContracts.some((contract) => contract.cadence === "weekly")
		).toBe(true);
		const other = missionCatalog.filter(
			({ id }) =>
				missionContractOf(missionContracts, id)?.statKey !== "missionsCompleted"
		);
		expect(other.map(({ id }) => id)).toEqual([]);
	});

	test("a mission with no clear keeps the contract it has", () => {
		const { missionContracts } = getPortalSnapshot(
			new Date("2026-12-07T04:00:00Z")
		);
		const waves = missionContracts.filter(
			(contract) => contract.id === "weekly-bigrock-mission"
		);
		expect(missionContractOf(waves, "mvm_bigrock_advanced2")?.id).toBe(
			"weekly-bigrock-mission"
		);
		expect(missionContractOf(waves, "mvm_nowhere")).toBeUndefined();
	});
});
