// Map stamps in the mock API (see dev-mock-api.ts): example mission clears,
// so the Collector's Book shows collected stamps and the Play screen marks
// cleared missions. Example data only.
//
//   MOCK_STAMPS=none   no clears (every stamp empty, no marks on Play)
//
// By default the example merc has cleared every mission on Mannworks (a gold
// stamp), some missions on two other maps, and two Workshop maps that are put
// in the rotation for the preview. On top of that, two of this week's
// missions and one Elite mission count as cleared, whatever the rotation is,
// so the Play screen always shows a few cleared marks and a few to do.

import type {
	PlaylistEntry,
	PlaylistState,
	PortalSnapshot,
} from "../packages/game-data/src/index";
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

/** Example clears in the current rotation: entry positions per playlist. */
const ROTATION_PICK: Readonly<Record<string, readonly number[]>> = {
	elite: [1],
	missions: [0, 2],
};

function contractId(missionId: string): string {
	return `mission-${missionId.replaceAll(/[^a-z0-9]+/g, "-")}-complete`;
}

/** The current-rotation entries the example merc has cleared. */
function rotationClears(
	playlists: readonly PlaylistState[]
): readonly PlaylistEntry[] {
	return playlists.flatMap((state) => {
		const picks = ROTATION_PICK[state.playlist.id] ?? [];
		return picks
			.map((index) => state.current.entries[index])
			.filter((entry): entry is PlaylistEntry => Boolean(entry));
	});
}

export function withMockStamps(
	contracts: PortalSnapshot["missionContracts"],
	playlists: readonly PlaylistState[] = []
): PortalSnapshot["missionContracts"] {
	if (!ON) {
		return contracts;
	}
	const stock = new Set([...CLEARED_STOCK].map(contractId));
	// Example rotation clears: an Attack on Teufort route by its weekly run
	// contract, any other mission by its clear contract.
	const rotation = rotationClears(playlists);
	const aotRuns = new Set(
		rotation
			.filter((entry) => entry.aotRouteId)
			.map((entry) => `weekly-aot-${entry.aotRouteId}-rift`)
	);
	for (const entry of rotation) {
		if (!entry.aotRouteId && entry.popfile) {
			stock.add(contractId(entry.popfile));
		}
	}
	const picked = WORKSHOP_MISSIONS.filter((mission) =>
		WORKSHOP_PICK.includes(mission.mapId)
	);
	// A Workshop mission cleared in the rotation needs its contract listed too.
	const workshopMissions = WORKSHOP_MISSIONS.filter(
		(mission) =>
			WORKSHOP_PICK.includes(mission.mapId) ||
			stock.has(contractId(mission.popfile))
	);
	const clearedWorkshop = new Set([
		...picked
			.filter(
				(mission, index) => mission.mapId === WORKSHOP_PICK[1] || index === 0
			)
			.map((mission) => contractId(mission.popfile)),
		...workshopMissions
			.map((mission) => contractId(mission.popfile))
			.filter((id) => stock.has(id)),
	]);
	const listed = new Set(contracts.map((contract) => contract.id));
	const workshopIds = new Set(
		workshopMissions
			.map((mission) => contractId(mission.popfile))
			.filter((id) => !listed.has(id))
	);
	const workshop = WORKSHOP_MISSION_CONTRACTS.filter((contract) =>
		workshopIds.has(contract.id)
	).map((contract) => ({
		...contract,
		progress: clearedWorkshop.has(contract.id) ? contract.goal : 0,
	})) as unknown as PortalSnapshot["missionContracts"];
	return [
		...contracts.map((contract) =>
			stock.has(contract.id) || aotRuns.has(contract.id)
				? { ...contract, progress: contract.goal }
				: contract
		),
		...workshop,
	];
}
