// Today's honours in the mock API (see dev-mock-api.ts and game-data
// honors.ts). EXAMPLE DATA ONLY: made-up holders and numbers.
//
//   MOCK_HONORS=open     (default) most honours held, the example merc
//                        (signed in) holds Moneybags and Asia Warlord
//   MOCK_HONORS=empty    nobody earned an honour yesterday
//   MOCK_HONORS=closed   answer 503, as an API that cannot read them would

import {
	HONOR_RULES,
	HONOR_SETTLE_DELAY_MS,
	HONORS_PATH,
	type HonorsAnswer,
	honorDayRange,
	lastHonorDay,
} from "../packages/game-data/src/index";

import { type MockAnswer, ok, refuse } from "./dev-mock/answer";
import { DAY } from "./dev-mock/time";
import { EXAMPLE_MERC } from "./dev-mock-examples";

const mode = process.env.MOCK_HONORS ?? "open";

const HOLDERS = [
	["warlord-eu-central", "Example Medic", "76561198000001002", 48_300],
	["warlord-us-east", "Example Soldier", "76561198000000021", 39_750],
	[
		"warlord-ap-southeast",
		EXAMPLE_MERC.displayName,
		EXAMPLE_MERC.steamId,
		52_900,
	],
	["scrap-king", "Example Heavy", "76561198000001001", 1412],
	["giant-killer", "Example Heavy", "76561198000001001", 38],
	["tank-breaker", "Example Demo", "76561198000000015", 11],
	["guardian-angel", "Example Medic", "76561198000001002", 64_200],
	["moneybags", EXAMPLE_MERC.displayName, EXAMPLE_MERC.steamId, 18_450],
	["last-mann-standing", "Example Engie", "76561198000001003", 41],
] as const;

export function handleMockHonors(request: Request): MockAnswer | null {
	if (new URL(request.url).pathname !== HONORS_PATH) {
		return null;
	}
	if (mode === "closed") {
		return refuse("Could not read the honours", 503);
	}
	const day = lastHonorDay(Date.now());
	const answer: HonorsAnswer = {
		day,
		endsAt: new Date(
			honorDayRange(day).end.getTime() + DAY + HONOR_SETTLE_DELAY_MS
		).toISOString(),
		holders:
			mode === "empty"
				? []
				: HOLDERS.map(([honorId, displayName, steamId, value]) => ({
						displayName,
						honorId,
						steamId,
						value,
						wonOn: day,
					})),
		warlordXpPercent: HONOR_RULES.warlordXpPercent,
		xpCapPercent: HONOR_RULES.xpCapPercent,
		xpPercent: HONOR_RULES.xpPercent,
	};
	return ok(answer);
}
