// Weapon mastery in the mock API (see dev-mock-api.ts and game-data
// weapon-mastery.ts). EXAMPLE DATA ONLY: the counts below are made up for
// previews, across several classes and every rank. Nothing of it may reach
// the app.
//
//   MOCK_WEAPONS=open     (default) the example merc's weapons; any merc's
//                         public page shows the same example weapons
//   MOCK_WEAPONS=empty    no weapon counted yet
//   MOCK_WEAPONS=closed   answer 404, as an API from before weapon mastery
//
// Routes: GET /api/renown/weapons (signed in) and
// GET /api/renown/weapons/player/:steamId (public).

import type {
	WeaponCounter,
	WeaponCounts,
	WeaponCountsById,
} from "../packages/game-data/src/index";
import {
	weaponMasteryDefinition,
	weaponMasterySnapshot,
	weaponRanksHeld,
	weaponTitles,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, refuse } from "./dev-mock/answer";

const mode = process.env.MOCK_WEAPONS ?? "open";

/**
 * Counts that reach `rank` and go `share` of the way into the next step,
 * then `extra` on top (a higher Strange count, for example).
 */
function countsFor(
	id: string,
	rank: number,
	share: number,
	extra: Partial<Record<WeaponCounter, number>> = {}
): WeaponCounts {
	const definition = weaponMasteryDefinition(id);
	if (!definition) {
		throw new Error(`Not a weapon: ${id}`);
	}
	const out: Partial<Record<WeaponCounter, number>> = {};
	definition.steps.forEach((step, index) => {
		let value = 0;
		if (index < rank) {
			value = step.goal;
		} else if (index === rank) {
			value = Math.floor(step.goal * share);
		}
		out[step.counter] = Math.max(out[step.counter] ?? 0, value);
	});
	for (const [counter, value] of Object.entries(extra)) {
		out[counter as WeaponCounter] = Math.max(
			out[counter as WeaponCounter] ?? 0,
			value
		);
	}
	return out;
}

// Example merc: a Soldier main with a Medic and an Engineer on the side,
// a few weapons of every other class, five weapons mastered (Gunsmith).
const EXAMPLE: WeaponCountsById = {
	// Soldier
	"direct-hit": countsFor("direct-hit", 5, 0, { kills: 8620 }),
	"black-box": countsFor("black-box", 4, 0.82),
	"rocket-launcher": countsFor("rocket-launcher", 3, 0.64),
	"buff-banner": countsFor("buff-banner", 3, 0.91),
	shotgun: countsFor("shotgun", 2, 0.4),
	"market-gardener": countsFor("market-gardener", 1, 0.7),
	gunboats: countsFor("gunboats", 0, 0.35),
	shovel: countsFor("shovel", 0, 0.6),
	// Medic
	"medi-gun": countsFor("medi-gun", 5, 0, { healing: 1_480_000 }),
	kritzkrieg: countsFor("kritzkrieg", 2, 0.82),
	"crusaders-crossbow": countsFor("crusaders-crossbow", 3, 0.3),
	ubersaw: countsFor("ubersaw", 1, 0.2),
	// Engineer
	wrench: countsFor("wrench", 4, 0.55),
	"frontier-justice": countsFor("frontier-justice", 3, 0.88),
	widowmaker: countsFor("widowmaker", 1, 0.5),
	"rescue-ranger": countsFor("rescue-ranger", 2, 0.15),
	// Heavy
	minigun: countsFor("minigun", 5, 0, { kills: 3100 }),
	natascha: countsFor("natascha", 2, 0.47),
	sandvich: countsFor("sandvich", 3, 0.95),
	// Spy
	knife: countsFor("knife", 5, 0, { kills: 2600 }),
	ambassador: countsFor("ambassador", 3, 0.72),
	"dead-ringer": countsFor("dead-ringer", 1, 0.4),
	// Pyro
	"flame-thrower": countsFor("flame-thrower", 5, 0, { kills: 4900 }),
	degreaser: countsFor("degreaser", 2, 0.6),
	// Demoman
	"stickybomb-launcher": countsFor("stickybomb-launcher", 4, 0.78),
	eyelander: countsFor("eyelander", 2, 0.33),
	// Sniper
	"sniper-rifle": countsFor("sniper-rifle", 3, 0.5),
	jarate: countsFor("jarate", 2, 0.9),
	// Scout
	scattergun: countsFor("scattergun", 1, 0.25),
};

function answer(withCounts: boolean) {
	const counts = mode === "empty" ? {} : EXAMPLE;
	const snapshot = weaponMasterySnapshot(counts);
	const held = weaponRanksHeld(snapshot);
	const weapons: Record<string, object> = {};
	for (const [id, progress] of Object.entries(snapshot)) {
		weapons[id] = withCounts ? { counts: counts[id] ?? {}, ...progress } : progress;
	}
	return withCounts
		? { held, titles: weaponTitles(held), weapons }
		: { titles: weaponTitles(held), weapons };
}

export function handleMockWeapons(
	request: Request,
	signedIn: boolean
): MockAnswer | null {
	const { pathname } = new URL(request.url);
	if (!pathname.startsWith("/api/renown/weapons")) {
		return null;
	}
	if (mode === "closed" || request.method !== "GET") {
		return refuse("Not in the mock API", 404);
	}
	if (pathname.startsWith("/api/renown/weapons/player/")) {
		return ok(answer(false));
	}
	if (pathname !== "/api/renown/weapons") {
		return refuse("Not in the mock API", 404);
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	return ok(answer(true));
}
