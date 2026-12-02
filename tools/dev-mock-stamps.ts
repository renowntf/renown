// Map stamps in the mock API (see dev-mock-api.ts): example mission clears,
// so the Collector's Book shows collected stamps. Example data only.
//
//   MOCK_STAMPS=none   no clears (every stamp empty)
//
// By default the example merc has cleared every mission on Mannworks (a gold
// stamp), some missions on two other maps, and two Workshop maps that are put
// in the rotation for the preview.

import type { PortalSnapshot } from "../packages/game-data/src/index";
import {
	MVM_MISSIONS,
	WORKSHOP_MISSION_CONTRACTS,
	WORKSHOP_MISSIONS,
} from "../packages/game-data/src/index";

const ON = process.env.MOCK_STAMPS !== "none";

const CLEARED_STOCK = new Set([
	...MVM_MISSIONS.filter((mission) => mission.mapId === "mvm_mannworks").map(
		(mission) => mission.id
	),
	"mvm_decoy",
	"mvm_decoy_intermediate",
	"mvm_bigrock",
]);

/** Two Workshop maps in the rotation, with one and all of their missions cleared. */
const WORKSHOP_PICK = ["mvm_metro_rc4", "mvm_coastrock_rc3"];

function contractId(missionId: string): string {
	return `mission-${missionId.replaceAll(/[^a-z0-9]+/g, "-")}-complete`;
}

export function withMockStamps(
	contracts: PortalSnapshot["missionContracts"]
): PortalSnapshot["missionContracts"] {
	if (!ON) {
		return contracts;
	}
	const stock = new Set([...CLEARED_STOCK].map(contractId));
	const workshopMissions = WORKSHOP_MISSIONS.filter((mission) =>
		WORKSHOP_PICK.includes(mission.mapId)
	);
	const clearedWorkshop = new Set(
		workshopMissions
			.filter(
				(mission, index) => mission.mapId === WORKSHOP_PICK[1] || index === 0
			)
			.map((mission) => contractId(mission.popfile))
	);
	const workshopIds = new Set(
		workshopMissions.map((mission) => contractId(mission.popfile))
	);
	const workshop = WORKSHOP_MISSION_CONTRACTS.filter((contract) =>
		workshopIds.has(contract.id)
	).map((contract) => ({
		...contract,
		progress: clearedWorkshop.has(contract.id) ? contract.goal : 0,
	})) as unknown as PortalSnapshot["missionContracts"];
	return [
		...contracts.map((contract) =>
			stock.has(contract.id)
				? { ...contract, progress: contract.goal }
				: contract
		),
		...workshop,
	];
}
