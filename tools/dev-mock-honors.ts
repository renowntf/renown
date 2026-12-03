// Today's honours in the mock API (see dev-mock-api.ts and game-data
// honors.ts). EXAMPLE DATA ONLY: made-up holders and numbers.
//
//   MOCK_HONORS=open     (default) most honours held, the example merc
//                        (signed in) holds Moneybags and Asia Warlord
//   MOCK_HONORS=empty    nobody earned an honour yesterday
//   MOCK_HONORS=closed   answer 404, as an API without honours would

import { type MockAnswer, ok, refuse } from "./dev-mock/answer";
import { HOUR } from "./dev-mock/time";
import { EXAMPLE_MERC } from "./dev-mock-examples";

const mode = process.env.MOCK_HONORS ?? "open";

/** The daily reset at 00:00 UTC that started today's honours. */
function todayStart(): Date {
	const now = new Date();
	return new Date(
		Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
	);
}

// The Steam ids match the mock's leaderboard rows and the signed-in merc, so
// the rosettes show next to those names too.
const HOLDERS = [
	["warlord-eu-central", "Example Medic", "76561198000001002", 48_300],
	["warlord-us-east", "Example Soldier", "76561198000000021", 39_750],
	["warlord-us-west", "Example Sniper", "76561198000000016", 31_200],
	["warlord-ap-southeast", EXAMPLE_MERC.displayName, EXAMPLE_MERC.steamId, 52_900],
	["scrap-king", "Example Heavy", "76561198000001001", 1412],
	["giant-killer", "Example Heavy", "76561198000001001", 38],
	["guardian-angel", "Example Medic", "76561198000001002", 64],
	["tank-breaker", "Example Demo", "76561198000000015", 11],
	["moneybags", EXAMPLE_MERC.displayName, EXAMPLE_MERC.steamId, 18_450],
	["last-mann-standing", "Example Engie", "76561198000001003", 41],
	["quickdraw", "Example Scout", "76561198000000014", 1085],
] as const;

export function handleMockHonors(
	request: Request
): MockAnswer | null {
	const url = new URL(request.url);
	if (url.pathname !== "/api/renown/honors") {
		return null;
	}
	if (mode === "closed") {
		return refuse("Not found", 404);
	}
	const startsAt = todayStart();
	const endsAt = new Date(startsAt.getTime() + 24 * HOUR);
	return ok({
		endsAt: endsAt.toISOString(),
		holders:
			mode === "empty"
				? []
				: HOLDERS.map(([honorId, displayName, steamId, value]) => ({
						displayName,
						honorId,
						image: null,
						steamId,
						value,
					})),
		startsAt: startsAt.toISOString(),
	});
}
