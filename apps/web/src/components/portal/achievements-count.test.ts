import { describe, expect, test } from "bun:test";
import {
	getPortalSnapshot,
	type PortalSnapshot,
	SEASON_CONTRACTS,
	SMISSMAS_CONTRACTS,
} from "@renown/game-data";

import { achievementStates } from "./achievements-count";

// Decorated counts season medals as the API does: those of every season, and
// no Smissmas stamps. Made-up progress only.

const done = (contracts: readonly { goal: number; id: string }[]) =>
	contracts.map((contract) => ({ ...contract, progress: contract.goal }));

function decorated(change: Partial<PortalSnapshot>) {
	const snapshot: PortalSnapshot = {
		...getPortalSnapshot(new Date("2026-12-20T12:00:00.000Z")),
		...change,
	};
	const { tier, value } =
		achievementStates(snapshot, true).find(
			({ definition }) => definition.id === "decorated"
		) ?? {};
	return { tier, value };
}

describe("the Decorated achievement", () => {
	const board = done([
		...SEASON_CONTRACTS.slice(0, 2),
		...SMISSMAS_CONTRACTS,
	]) as unknown as PortalSnapshot["seasonContracts"];

	test("counts no Smissmas contract", () => {
		expect(decorated({ seasonContracts: board })).toEqual({
			tier: 0,
			value: 2,
		});
	});

	test("counts the medals of earlier seasons", () => {
		const seasonMedals = [1, 2, 3].flatMap((season) =>
			SEASON_CONTRACTS.slice(0, 2).map(({ id }) => ({
				contractId: id,
				season,
			}))
		);
		expect(decorated({ seasonContracts: board, seasonMedals })).toEqual({
			tier: 1,
			value: 6,
		});
		expect(decorated({ seasonContracts: board, seasonMedals: [] })).toEqual({
			tier: -1,
			value: 0,
		});
	});
});
