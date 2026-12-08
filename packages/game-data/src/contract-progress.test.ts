import { describe, expect, test } from "bun:test";

import { DEFAULT_ADMIN_CONFIG } from "./admin-config";
import {
	contractProgressFromReport,
	withContractProgress,
	withoutContractProgress,
	withReportedProgress,
} from "./contract-progress";
import type { ContractDefinition } from "./contract-types";
import { CONTRACTS } from "./contracts";
import { getPortalSnapshot, type PortalSnapshot } from "./portal";
import { MASTERY_CONTRACTS, SEASON_CONTRACTS } from "./season-contracts";
import { SMISSMAS_CONTRACTS } from "./smissmas";

const DATE = new Date("2026-12-07T04:00:00Z");

/** Every contract of every list a portal snapshot holds. */
function everyContract(snapshot: PortalSnapshot): ContractDefinition[] {
	return [
		...snapshot.mapContracts,
		...snapshot.masteryContracts,
		...snapshot.missionContracts,
		...snapshot.seasonContracts,
		...[
			snapshot.dailyMission,
			snapshot.today,
			...snapshot.dailyExpeditions,
		].map((rotation) => rotation.contract),
		...[snapshot.week, ...snapshot.weeklyMissions].flatMap((rotation) => [
			rotation.mission,
			rotation.rift,
		]),
	];
}

/** A stored config's contracts, each carrying a progress count. */
function withProgress<Contract extends { progress?: number }>(
	contracts: readonly Contract[]
): Contract[] {
	return contracts.map((contract) => ({ ...contract, progress: 105 }));
}

describe("Contract progress", () => {
	test("no contract definition carries a progress count", () => {
		for (const contract of [
			...CONTRACTS,
			...SEASON_CONTRACTS,
			...MASTERY_CONTRACTS,
			...SMISSMAS_CONTRACTS,
		]) {
			expect({ id: contract.id, progress: contract.progress }).toEqual({
				id: contract.id,
				progress: 0,
			});
		}
	});

	test("the default snapshot shows 0 on every contract", () => {
		const contracts = everyContract(getPortalSnapshot(DATE));
		expect(contracts.length).toBeGreaterThan(0);
		expect(contracts.filter((contract) => contract.progress !== 0)).toEqual([]);
	});

	test("a config carrying progress counts does not leak them", () => {
		const snapshot = getPortalSnapshot(DATE, {
			...DEFAULT_ADMIN_CONFIG,
			contracts: withProgress(DEFAULT_ADMIN_CONFIG.contracts),
			masteryContracts: withProgress(DEFAULT_ADMIN_CONFIG.masteryContracts),
			seasonContracts: withProgress(DEFAULT_ADMIN_CONFIG.seasonContracts),
		});
		const contracts = everyContract(snapshot);
		expect(contracts.length).toBeGreaterThan(0);
		expect(contracts.filter((contract) => contract.progress !== 0)).toEqual([]);
	});

	test("a merc's counts land on their contracts and nowhere else", () => {
		const base = getPortalSnapshot(DATE);
		const seasonId = base.seasonContracts[0]?.id ?? "";
		expect(seasonId).not.toBe("");
		const counted = withContractProgress(base, new Map([[seasonId, 7]]));
		expect(
			everyContract(counted)
				.filter((contract) => contract.progress !== 0)
				.map(({ id, progress }) => ({ id, progress }))
		).toEqual([{ id: seasonId, progress: 7 }]);
	});

	test("a visitor's snapshot has no progress field on any contract", () => {
		const base = withContractProgress(
			getPortalSnapshot(DATE),
			new Map([["season-kill-feed", 105]])
		);
		const open = withoutContractProgress(base);
		const contracts = everyContract(open as unknown as PortalSnapshot);
		expect(contracts.length).toBe(everyContract(base).length);
		expect(contracts.filter((contract) => "progress" in contract)).toEqual([]);
		expect(contracts.map((contract) => contract.id)).toEqual(
			everyContract(base).map((contract) => contract.id)
		);
	});

	test("the site reads a missing count as 0 and keeps a reported one", () => {
		const seasonId = getPortalSnapshot(DATE).seasonContracts[0]?.id ?? "";
		const signedOut = withReportedProgress(
			withoutContractProgress(getPortalSnapshot(DATE))
		);
		expect(
			everyContract(signedOut).filter((contract) => contract.progress !== 0)
		).toEqual([]);
		const signedIn = withReportedProgress(
			withContractProgress(getPortalSnapshot(DATE), new Map([[seasonId, 9]]))
		);
		expect(
			everyContract(signedIn)
				.filter((contract) => contract.progress !== 0)
				.map(({ id, progress }) => ({ id, progress }))
		).toEqual([{ id: seasonId, progress: 9 }]);
	});

	test("a report keeps only whole, non-negative counts by contract id", () => {
		const progress = contractProgressFromReport([
			{ completed: false, id: "season-kill-feed", progress: 42.9 },
			{ id: "negative", progress: -1 },
			{ id: "not-a-number", progress: "12" },
			{ id: "infinite", progress: Number.POSITIVE_INFINITY },
			{ progress: 3 },
			null,
			"season-big-targets",
		]);
		expect([...progress]).toEqual([["season-kill-feed", 42]]);
		expect(contractProgressFromReport(undefined).size).toBe(0);
		expect(contractProgressFromReport({ id: "x", progress: 1 }).size).toBe(0);
	});
});
