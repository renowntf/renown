// Gauntlet perk picks in the mock API (see dev-mock-api.ts, game-data
// run-picks.ts and gauntlet-picks.ts). The perks are the real Gauntlet
// catalog, drawn the way the API draws them; the run, the squad and their
// picks are EXAMPLE DATA ONLY, so the MOTD pick page can be previewed without
// a game server.
//
//   GET  /api/renown/pick   the example merc's open pick
//   POST /api/renown/pick   { pickId, offerId } takes one
//   DELETE /api/renown/pick opens a fresh pick at once (previews only)
//   MOCK_PICK=chosen        start with the pick already taken
//   MOCK_PICK=none          answer 404, as when no pick is open
//
// A pick lasts 40 seconds; a new one opens 20 seconds after it ends. The other
// mercs lock in over the first seconds so the squad strip moves.

import {
	GAUNTLET_PICK_SECONDS,
	gauntletPerkById,
	gauntletPickBuild,
	gauntletPickMission,
	gauntletPickOffer,
	type RunPickOffer,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";
import { EXAMPLE_MERC } from "./dev-mock-examples";

const mode = process.env.MOCK_PICK ?? "open";

/** The example merc's build before this pick, and what they are offered. */
const BUILD = { deep_pockets: 1, quick_hands: 2, rapid_fire: 1 };
const OFFERS: RunPickOffer[] = ["steady_aim", "rapid_fire", "glass_cannon"].flatMap((id) => {
	const offer = gauntletPickOffer(id, BUILD[id as keyof typeof BUILD] ?? 0);
	return offer ? [offer] : [];
});

const OTHERS = [
	{ after: 3, classId: "medic", name: "Example Medic", perk: "overheal" },
	{ after: 11, classId: "heavy", name: "Example Heavy", perk: "sandbag_plating" },
	{ after: 6, classId: "engineer", name: "Example Engineer", perk: "scavenger" },
	{ after: Number.POSITIVE_INFINITY, classId: "demoman", name: "Example Demoman", perk: "phoenix" },
] as const;

function pickedOf(id: string | null) {
	const perk = id ? gauntletPerkById(id) : undefined;
	return perk ? { icon: perk.icon, name: perk.name, quality: perk.quality } : null;
}

let openedAt = Date.now();
let round = 5;
let chosen: string | null = mode === "chosen" ? "rapid_fire" : null;

function current() {
	const age = (Date.now() - openedAt) / 1000;
	if (age > GAUNTLET_PICK_SECONDS + 20) {
		openedAt = Date.now();
		round += 1;
		chosen = null;
	}
}

function body() {
	const age = (Date.now() - openedAt) / 1000;
	return {
		build: gauntletPickBuild(BUILD),
		chosen,
		expiresAt: new Date(openedAt + GAUNTLET_PICK_SECONDS * 1000).toISOString(),
		mission: gauntletPickMission("Decoy"),
		offers: OFFERS,
		pickId: `example-pick-${round}`,
		round,
		squad: [
			{
				classId: "soldier",
				name: EXAMPLE_MERC.displayName,
				picked: pickedOf(chosen),
				self: true,
				steamId: EXAMPLE_MERC.steamId,
			},
			...OTHERS.map((merc, index) => ({
				classId: merc.classId,
				name: merc.name,
				picked: age >= merc.after ? pickedOf(merc.perk) : null,
				self: false,
				steamId: `7656119800000100${index + 2}`,
			})),
		],
		wave: round,
	};
}

export async function handleMockPick(
	request: Request,
	signedIn: boolean
): Promise<MockAnswer | null> {
	const { pathname } = new URL(request.url);
	if (pathname !== "/api/renown/pick") {
		return null;
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	if (mode === "none") {
		return refuse("No pick is open", 404);
	}
	if (request.method === "DELETE") {
		// Previews only: open a fresh pick now.
		openedAt = Date.now();
		chosen = null;
		return ok(body());
	}
	current();
	if (request.method === "POST") {
		const answer = await readJsonBody(request);
		if (answer.pickId !== `example-pick-${round}`) {
			return refuse("That pick has closed", 409);
		}
		if (chosen) {
			return refuse("Already picked", 409);
		}
		if (!OFFERS.some((offer) => offer.id === answer.offerId)) {
			return refuse("Not one of your offers", 400);
		}
		chosen = answer.offerId as string;
		return ok(body());
	}
	return ok(body());
}
