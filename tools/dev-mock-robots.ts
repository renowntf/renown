// The robot log in the mock API (see dev-mock-api.ts and game-data
// mvm-robots.ts), in Engineering's shape. EXAMPLE DATA ONLY: a few robots the
// example merc met, one nameless giant and one boss, and two Halloween bosses.

import { type MockAnswer, ok } from "./dev-mock/answer";

const AT = "2026-11-20T19:42:00.000Z";

function entry(
	id: string,
	name: string,
	robotClass: string,
	seen: number,
	destroyed: number,
	firstMission: string,
	giant = false,
	boss = false
) {
	return {
		boss,
		class: robotClass,
		destroyed,
		firstDestroyedAt: destroyed > 0 ? AT : null,
		firstMission,
		firstSeenAt: AT,
		giant,
		icon: "",
		id,
		lastSeenAt: AT,
		missions: [firstMission],
		name,
		seen,
	};
}

const SIGNED_OUT = {
	robots: [],
	steamId: null,
	totals: { destroyed: 0, kindsDestroyed: 0, kindsSeen: 0, seen: 0 },
};

/** `GET /api/renown/robots`: the example merc's log, or an empty one. */
export function handleMockRobots(
	request: Request,
	signedIn: boolean
): MockAnswer | null {
	if (new URL(request.url).pathname !== "/api/renown/robots") {
		return null;
	}
	if (!signedIn) {
		return ok(SIGNED_OUT);
	}
	return ok({
		robots: [
			entry(
				"captain-punch",
				"Captain Punch",
				"heavy",
				2,
				1,
				"mvm_bigrock_advanced2",
				true,
				true
			),
			entry("heavy", "Heavy", "heavy", 14, 11, "mvm_coaltown", true),
			entry(
				"giant-deflector-heavy",
				"Giant Deflector Heavy",
				"heavy",
				19,
				15,
				"mvm_mannworks_advanced",
				true
			),
			entry(
				"uber-medic",
				"Uber Medic",
				"medic",
				220,
				187,
				"mvm_decoy"
			),
			entry(
				"heavyweight-champ",
				"Heavyweight Champ",
				"heavy",
				410,
				377,
				"mvm_decoy_intermediate2"
			),
			entry(
				"bowman",
				"Bowman",
				"sniper",
				96,
				81,
				"mvm_decoy_intermediate"
			),
		],
		// Halloween bosses, in Engineering's shape
		// (HalloweenBossLogEntry): two met, one defeated.
		bosses: [
			{
				defeated: 1,
				firstDefeatedAt: AT,
				firstMission: "mvm_coaltown_advanced",
				firstSeenAt: AT,
				id: "halloween-merasmus",
				lastSeenAt: AT,
				missions: ["mvm_coaltown_advanced"],
				name: "Merasmus",
				seen: 2,
			},
			{
				defeated: 0,
				firstDefeatedAt: null,
				firstMission: "mvm_decoy_advanced",
				firstSeenAt: AT,
				id: "halloween-monoculus",
				lastSeenAt: AT,
				missions: ["mvm_decoy_advanced"],
				name: "MONOCULUS!",
				seen: 1,
			},
		],
		steamId: "76561198000000000",
		totals: {
			destroyed: 672,
			kindsDestroyed: 6,
			kindsSeen: 6,
			seen: 761,
		},
	});
}
