// Mission and map ratings in the mock API (see dev-mock-api.ts and the API's
// routes/match-ratings-public.ts). EXAMPLE DATA ONLY: the counts below are
// made up from each mission's name, the same on every run, so the stars show
// on mission sheets and map records without the real API.
//
//   MOCK_RATINGS=open     (default) most missions and maps rated; about one in
//                         six has fewer than 5 ratings and stays unlisted
//   MOCK_RATINGS=empty    nothing rated yet (every list empty)
//   MOCK_RATINGS=closed   answer 404, as an older API would
//
// The admin summary (GET /api/renown/admin/match-ratings) is answered too,
// signed in only.

import {
	AOT_ROUTES,
	MVM_MISSIONS,
	WORKSHOP_MISSIONS,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, refuse } from "./dev-mock/answer";
import { fnv1a } from "./dev-mock/random";

const mode = process.env.MOCK_RATINGS ?? "open";
const MINIMUM = 5;

interface Spread {
	bad: number;
	good: number;
	very_good: number;
}

/** Example answers for one mission: some loved, some not. */
function exampleSpread(id: string): Spread {
	const n = fnv1a(id);
	const total = n % 6 === 0 ? 1 + (n % 4) : 6 + (n % 140);
	const veryGood = Math.round(total * (0.2 + ((n >>> 8) % 50) / 100));
	const bad = Math.min(
		total - veryGood,
		Math.round(total * (((n >>> 16) % 30) / 100))
	);
	return { bad, good: total - veryGood - bad, very_good: veryGood };
}

const missions = [
	...[...MVM_MISSIONS, ...WORKSHOP_MISSIONS].map((mission) => ({
		id: mission.popfile.toLowerCase(),
		map: mission.mapId,
	})),
	...AOT_ROUTES.map((route) => ({
		id: route.popfile.toLowerCase(),
		map: route.mapId,
	})),
].map((mission) => ({ ...mission, spread: exampleSpread(mission.id) }));

function item(id: string, map: string, spread: Spread) {
	const count = spread.bad + spread.good + spread.very_good;
	const average = count > 0 ? (spread.good + spread.very_good * 2) / count : 0;
	return {
		average: Math.round(average * 100) / 100,
		count,
		distribution: spread,
		id,
		map,
		stars: Math.round((1 + average * 2) * 10) / 10,
	};
}

function list(kind: "maps" | "missions") {
	if (mode === "empty") {
		return [];
	}
	if (kind === "missions") {
		return missions
			.map((mission) => item(mission.id, mission.map, mission.spread))
			.filter((entry) => entry.count >= MINIMUM)
			.sort((a, b) => b.count - a.count);
	}
	const maps = new Map<string, Spread>();
	for (const mission of missions) {
		const sum = maps.get(mission.map) ?? { bad: 0, good: 0, very_good: 0 };
		sum.bad += mission.spread.bad;
		sum.good += mission.spread.good;
		sum.very_good += mission.spread.very_good;
		maps.set(mission.map, sum);
	}
	return [...maps]
		.map(([map, spread]) => item(map, map, spread))
		.filter((entry) => entry.count >= MINIMUM)
		.sort((a, b) => b.count - a.count);
}

function tally(spread: Spread) {
	const count = spread.bad + spread.good + spread.very_good;
	return {
		...spread,
		count,
		score:
			count > 0
				? Math.round(((spread.good + spread.very_good * 2) / count) * 100) / 100
				: 0,
	};
}

function adminSummary() {
	const rated = mode === "empty" ? [] : missions;
	const total = { bad: 0, good: 0, very_good: 0 };
	for (const mission of rated) {
		total.bad += mission.spread.bad;
		total.good += mission.spread.good;
		total.very_good += mission.spread.very_good;
	}
	const share = (part: number): Spread => ({
		bad: Math.round(total.bad * part),
		good: Math.round(total.good * part),
		very_good: Math.round(total.very_good * part),
	});
	const side = {
		byDay: [],
		byMission: rated
			.map((mission) => ({ key: mission.id, tally: tally(mission.spread) }))
			.sort((a, b) => b.tally.count - a.tally.count)
			.slice(0, 25),
		byModifier: [{ key: "none", tally: tally(total) }],
		byOutcome: [
			{ key: "won", tally: tally(share(0.7)) },
			{ key: "lost", tally: tally(share(0.3)) },
		],
		byPlaylist: [
			{ key: "missions", tally: tally(share(0.6)) },
			{ key: "blitz", tally: tally(share(0.4)) },
		],
		total: tally(total),
	};
	// The match answers at the top, the mission answers under `mission`: the
	// same example counts for both.
	return { ...side, latest: [], mission: side, modifiers: [] };
}

export function handleMockRatings(
	request: Request,
	signedIn: boolean
): MockAnswer | null {
	const { pathname } = new URL(request.url);
	const kind =
		pathname === "/api/renown/ratings/missions"
			? "missions"
			: pathname === "/api/renown/ratings/maps"
				? "maps"
				: null;
	const admin = pathname === "/api/renown/admin/match-ratings";
	if (!(kind || admin)) {
		return null;
	}
	if (mode === "closed") {
		return refuse("Not in the mock API", 404);
	}
	if (admin) {
		return signedIn
			? ok(adminSummary())
			: refuse("Authentication required", 401);
	}
	return ok({
		items: list(kind ?? "missions"),
		minimum: MINIMUM,
		updatedAt: new Date().toISOString(),
	});
}
