// Class clears in the mock API (see dev-mock-api.ts and game-data
// class-clears.ts). EXAMPLE DATA ONLY: the example merc completed a few
// missions as one or two classes and cleared some waves as others.

import {
	classClearXpLeft,
	type MissionClassClears,
} from "../packages/game-data/src/index";

import { type MockAnswer, ok } from "./dev-mock/answer";

const MISSIONS: MissionClassClears[] = [
	{
		classes: ["soldier", "medic"],
		missionId: "mvm_area_52_rc4",
		roster: false,
		waves: {
			heavy: [1, 2, 3],
			medic: [1, 2, 3, 4, 5, 6, 7],
			pyro: [1],
			soldier: [1, 2, 3, 4, 5, 6, 7],
		},
	},
	{
		classes: ["engineer"],
		missionId: "mvm_badwater_final",
		roster: false,
		waves: { engineer: [1, 2, 3, 4, 5, 6], pyro: [1] },
	},
	{
		classes: [],
		missionId: "mvm_badwater_final_advanced",
		roster: false,
		waves: { scout: [1, 2] },
	},
];

/** `GET /api/renown/class-clears`: the example merc's clears, or none. */
export function handleMockClassClears(
	request: Request,
	signedIn: boolean
): MockAnswer | null {
	if (new URL(request.url).pathname !== "/api/renown/class-clears") {
		return null;
	}
	if (!signedIn) {
		return ok({ missions: [], steamId: null, xp: 0 });
	}
	return ok({
		missions: MISSIONS,
		steamId: "76561198000000000",
		// What the example has earned: what its missions had, less what is left.
		xp: MISSIONS.reduce(
			(sum, mission) =>
				sum + classClearXpLeft(mission.missionId, undefined) - classClearXpLeft(mission.missionId, mission),
			0
		),
	});
}
