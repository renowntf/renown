import { describe, expect, test } from "bun:test";

import { DEFAULT_ADMIN_CONFIG } from "../src/admin-config";
import {
	bountyCount,
	bountyProgressOf,
	reportedBountyProgress,
} from "../src/bounty-progress";
import {
	contractProgressFromReport,
	withContractProgress,
	withoutContractProgress,
	withReportedProgress,
} from "../src/contract-progress";
import { MVM_ROBOT_BOUNTIES } from "../src/mvm-robots";
import { getPortalSnapshot } from "../src/portal";
import {
	ALWAYS_TRACKED_CONTRACTS,
	ROBOT_BOUNTY_CONTRACTS,
} from "../src/server-contracts";

// Robot bounties sit on no portal contract list, so the Contracts page read
// their counts from a list that never had them and showed 0 for every merc.
// The portal answer now carries a signed-in merc's bounty counts beside the
// lists, by the ids game servers report.

const DATE = new Date("2026-12-07T04:00:00Z");

/** Every bounty id and bonus objective id the site draws a meter for. */
const SHOWN_IDS = MVM_ROBOT_BOUNTIES.flatMap((bounty) => [
	bounty.id,
	...bounty.objectives.map((objective) => objective.id),
]);

const [first] = MVM_ROBOT_BOUNTIES;
const [bonus] = first?.objectives ?? [];
if (!(first && bonus)) {
	throw new Error("No robot bounty with a bonus objective to test with");
}
const bountyId = first.id;
const bonusId = bonus.id;

describe("Robot bounty counts on the portal", () => {
	test("every id the site shows is an id game servers report", () => {
		const sent = new Set(ROBOT_BOUNTY_CONTRACTS.map((row) => row.id));
		expect(SHOWN_IDS.length).toBe(ROBOT_BOUNTY_CONTRACTS.length);
		expect(SHOWN_IDS.filter((id) => !sent.has(id))).toEqual([]);
	});

	test("every bounty id passes for one, and no other contract's id does", () => {
		const bounties = new Set(SHOWN_IDS);
		const others = [
			...ALWAYS_TRACKED_CONTRACTS,
			...DEFAULT_ADMIN_CONFIG.contracts,
			...getPortalSnapshot(DATE).seasonContracts,
			...getPortalSnapshot(DATE).masteryContracts,
		]
			// A portal contract without an id is never reported by a server.
			.flatMap(({ id }) => (id && !bounties.has(id) ? [id] : []));
		const kept = bountyProgressOf(
			[...SHOWN_IDS, ...others].map((id) => [id, 1] as const)
		);
		expect(Object.keys(kept).sort()).toEqual([...bounties].sort());
	});

	test("every bounty and bonus count a server reports reaches the site", () => {
		const report = SHOWN_IDS.map((id, index) => ({
			completed: false,
			id,
			progress: index + 1,
		}));
		const answer = withContractProgress(
			getPortalSnapshot(DATE),
			contractProgressFromReport(report)
		);
		// The API answer goes over JSON and the site reads it back.
		const site = withReportedProgress(JSON.parse(JSON.stringify(answer)));
		for (const [index, id] of SHOWN_IDS.entries()) {
			expect(bountyCount(site.bountyProgress, id)).toBe(index + 1);
		}
	});

	test("only bounty ids are kept, other contracts stay on their lists", () => {
		const progress = contractProgressFromReport([
			{ id: bountyId, progress: 40 },
			{ id: bonusId, progress: 2 },
			{ id: "season-kill-feed", progress: 42 },
		]);
		const answer = withContractProgress(getPortalSnapshot(DATE), progress);
		expect(answer.bountyProgress).toEqual({ [bonusId]: 2, [bountyId]: 40 });
		expect(
			answer.seasonContracts.find((row) => row.id === "season-kill-feed")
				?.progress
		).toBe(42);
	});

	test("a new account and a visitor get no bounty count", () => {
		const fresh = withContractProgress(getPortalSnapshot(DATE));
		expect(fresh.bountyProgress).toEqual({});
		expect(bountyCount(fresh.bountyProgress, bountyId)).toBe(0);
		const visitor = withoutContractProgress(
			withContractProgress(
				getPortalSnapshot(DATE),
				contractProgressFromReport([{ id: bountyId, progress: 40 }])
			)
		);
		expect("bountyProgress" in visitor).toBe(false);
		expect(withReportedProgress(visitor).bountyProgress).toEqual({});
	});

	test("counts that are not whole numbers of 0 or more are dropped", () => {
		expect(
			bountyProgressOf([
				[bountyId, -1],
				[bonusId, "3"],
			])
		).toEqual({});
		expect(bountyProgressOf([[bountyId, 12.7]])).toEqual({ [bountyId]: 12 });
		expect(reportedBountyProgress(null)).toEqual({});
		expect(reportedBountyProgress([40])).toEqual({});
		expect(reportedBountyProgress({ [bountyId]: 5, other: 9 })).toEqual({
			[bountyId]: 5,
		});
		expect(bountyCount(undefined, bountyId)).toBe(0);
		expect(bountyCount({}, "constructor")).toBe(0);
	});
});
