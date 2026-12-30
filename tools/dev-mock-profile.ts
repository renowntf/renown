// The profile hero in the mock API (see dev-mock-api.ts): which stats a merc
// shows there and their Renown ID card. EXAMPLE DATA ONLY: the example merc's
// picks are kept in memory, every other merc has none, and the numbers on the
// cards are made up.
//
//   MOCK_ID_CARD=gold|silver|steel   the finish of the example merc's card
//   MOCK_ID_CARD=none                nobody has a card

import {
	isProfileStatKey,
	PROFILE_STAT_SLOTS,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";
import { EXAMPLE_MERC } from "./dev-mock-examples";

const NUMBERS: Readonly<Record<string, number>> = {
	gold: 7,
	silver: 412,
	steel: 2048,
};
const EXAMPLE_TOTAL = 12_000;

let mockPicks: string[] = [];

/** The example merc's number by finish; any other merc's by their Steam id. */
function cardAnswer(steamId: string): MockAnswer {
	const finish = process.env.MOCK_ID_CARD ?? "gold";
	if (finish === "none") {
		return ok({ number: null, steamId });
	}
	const mine = steamId === EXAMPLE_MERC.steamId;
	return ok({
		firstSignInAt: "2026-09-14T18:20:00.000Z",
		name: mine ? EXAMPLE_MERC.displayName : "Example Recruit",
		number: mine ? (NUMBERS[finish] ?? 7) : Number(steamId.slice(-4)) + 1,
		role: "Merc",
		steamId,
		total: EXAMPLE_TOTAL,
	});
}

/** `POST /api/renown/profile`, `GET /api/renown/profile/player/:id` and
 *  `GET /api/renown/member-card/:id`; null for any other request. */
export async function handleMockProfile(
	request: Request,
	signedIn: boolean
): Promise<MockAnswer | null> {
	const { pathname } = new URL(request.url);
	const card = pathname.match(/^\/api\/renown\/member-card\/(\d{17})$/);
	if (card?.[1]) {
		return cardAnswer(card[1]);
	}
	const player = pathname.match(/^\/api\/renown\/profile\/player\/(\d{17})$/);
	if (player?.[1]) {
		const mine = player[1] === EXAMPLE_MERC.steamId;
		return ok({ statDisplays: mine ? mockPicks : [], steamId: player[1] });
	}
	if (pathname !== "/api/renown/profile" || request.method !== "POST") {
		return null;
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	const { statDisplays } = await readJsonBody(request);
	if (
		!(Array.isArray(statDisplays) && statDisplays.every(isProfileStatKey)) ||
		statDisplays.length > PROFILE_STAT_SLOTS
	) {
		return refuse("Invalid profile", 400);
	}
	mockPicks = statDisplays;
	return { body: { saved: true, statDisplays: mockPicks }, status: 202 };
}
