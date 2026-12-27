import { describe, expect, test } from "bun:test";

import {
	ALWAYS_TRACKED_CONTRACTS,
	CHARGE_MASTERY_CONTRACTS,
	CLASS_MASTERY_CONTRACTS,
	CONTRACTS,
	GAUNTLET_CONTRACTS,
	INVASION_CONTRACTS,
	MASTERY_SERVER_CONTRACTS,
	MAX_SERVER_CONTRACTS,
	MVM_ROBOT_BOUNTIES,
	OBJECTIVE_CONTRACTS,
	ROBOT_BOUNTY_CONTRACTS,
	SEASON_SERVER_CONTRACTS,
	WORKSHOP_MISSIONS,
	withGameServerContracts,
} from "../src/index";

describe("game server contract list", () => {
	test("bounties, their bonus objectives and mastery all fit, Workshop too", () => {
		expect(ROBOT_BOUNTY_CONTRACTS.filter((row) => !row.parent)).toHaveLength(
			MVM_ROBOT_BOUNTIES.length
		);
		const ids = new Set(ROBOT_BOUNTY_CONTRACTS.map((row) => row.id));
		for (const row of ROBOT_BOUNTY_CONTRACTS) {
			if (row.parent) {
				expect(ids.has(row.parent)).toBe(true);
			}
			expect(row.event).toBe("renown_robot_destroyed");
			expect(row.filters?.robot).toBeTruthy();
		}
		const list = withGameServerContracts(CONTRACTS);
		expect(list).toHaveLength(
			CONTRACTS.length +
				CLASS_MASTERY_CONTRACTS.length +
				CHARGE_MASTERY_CONTRACTS.length +
				SEASON_SERVER_CONTRACTS.length +
				MASTERY_SERVER_CONTRACTS.length +
				ROBOT_BOUNTY_CONTRACTS.length +
				OBJECTIVE_CONTRACTS.length +
				INVASION_CONTRACTS.length +
				GAUNTLET_CONTRACTS.length
		);
		expect(withGameServerContracts(list)).toBe(list);
		expect(list.length + WORKSHOP_MISSIONS.length).toBeLessThanOrEqual(
			MAX_SERVER_CONTRACTS
		);
		expect(new Set(list.map((row) => row.id)).size).toBe(list.length);
	});

	test("every id and filter fits a game server's slots", () => {
		// The plugin keeps a contract id in 95 characters, a filter value in 159.
		for (const row of withGameServerContracts(CONTRACTS)) {
			expect((row.id ?? "").length).toBeLessThan(96);
			expect((row.parent ?? "").length).toBeLessThan(96);
			for (const value of Object.values(row.filters ?? {})) {
				expect(value.length).toBeLessThan(160);
			}
		}
	});

	test("the configured list gives way at the end when it is too long", () => {
		const long = Array.from({ length: MAX_SERVER_CONTRACTS }, (_, i) => ({
			id: `filler-${i}`,
		}));
		const list = withGameServerContracts(long);
		expect(list).toHaveLength(MAX_SERVER_CONTRACTS);
		expect(list.at(-1)?.id).toBe(ALWAYS_TRACKED_CONTRACTS.at(-1)?.id);
		expect(list[0]?.id).toBe("filler-0");
	});
});
