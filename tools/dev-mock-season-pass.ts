// The season battle pass in the mock API (see dev-mock-api.ts and game-data
// season-pass.ts). EXAMPLE DATA ONLY: the example merc's pass is made up for
// previews. Nothing of it may reach the app.
//
//   MOCK_PASS=open     (default) level 17 of the current season, levels 1 to
//                      14 claimed, so 15 to 17 wait to be claimed; the
//                      premium column as the season config has it (hidden
//                      unless Admin turns it on)
//   MOCK_PASS=preview  the same with the premium column greyed, as the
//                      season config's premiumColumn "preview" shows it
//   MOCK_PASS=plus     the same with Renown Plus and the premium column on
//   MOCK_PASS=closed   answer 404, as an API from before the pass does
//   MOCK_PASS_DATE=2026-12-05   show the pass of the season on that day, for
//                      example December's Smissmas pass before 1 December
//
//   GET  /api/renown/season-pass
//   POST /api/renown/season-pass/claim   { rewardId }

import {
	battlePassSeasonAt,
	battlePassXpForLevel,
	getPortalSnapshot,
	type PremiumColumnMode,
	passForSeason,
	premiumColumnOf,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";

const mode = process.env.MOCK_PASS ?? "open";

/** The example merc's level, and XP inside it. */
const EXAMPLE_LEVEL = 17;
const EXAMPLE_XP_INTO_LEVEL = 430;

function mockNow(): Date {
	const day = process.env.MOCK_PASS_DATE;
	return day ? new Date(`${day}T12:00:00Z`) : new Date();
}

function currentPass() {
	const now = mockNow();
	return passForSeason(battlePassSeasonAt(getPortalSnapshot(now).season, now));
}

/** The premium column the mock answers: MOCK_PASS's, else the season's. */
function mockPremiumColumn(): PremiumColumnMode {
	if (mode === "plus") {
		return "on";
	}
	if (mode === "preview") {
		return "preview";
	}
	return premiumColumnOf(getPortalSnapshot(mockNow()).season);
}

let claimedSeason: string | null = null;
let claimed = new Set<string>();

function examplePass() {
	const pass = currentPass();
	if (claimedSeason !== pass.seasonId) {
		// A new season: start the example over.
		claimedSeason = pass.seasonId;
		claimed = new Set(
			pass.rewards
				.filter((reward) => reward.track === "free" && reward.level <= 14)
				.map((reward) => reward.id)
		);
	}
	return pass;
}

function state() {
	const pass = examplePass();
	const xp = battlePassXpForLevel(EXAMPLE_LEVEL) + EXAMPLE_XP_INTO_LEVEL;
	return {
		claimed: [...claimed],
		items: pass.rewards.flatMap((reward) =>
			reward.cosmeticId && claimed.has(reward.id)
				? [{ cosmeticId: reward.cosmeticId, kind: reward.kind }]
				: []
		),
		level: EXAMPLE_LEVEL,
		premium: mode === "plus",
		premiumColumn: mockPremiumColumn(),
		seasonId: pass.seasonId,
		theme: pass.theme,
		xp,
		xpToNext: battlePassXpForLevel(EXAMPLE_LEVEL + 1) - xp,
	};
}

export async function handleMockSeasonPass(
	request: Request,
	signedIn: boolean
): Promise<MockAnswer | null> {
	const { pathname } = new URL(request.url);
	if (
		pathname !== "/api/renown/season-pass" &&
		pathname !== "/api/renown/season-pass/claim"
	) {
		return null;
	}
	if (mode === "closed") {
		return refuse("Not in the mock API", 404);
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	if (pathname === "/api/renown/season-pass") {
		return ok(state());
	}
	if (request.method !== "POST") {
		return refuse("Use POST", 405);
	}
	const { rewardId } = await readJsonBody(request);
	const pass = examplePass();
	const reward = pass.rewards.find((entry) => entry.id === rewardId);
	if (!reward) {
		return refuse("No such reward this season", 400);
	}
	if (reward.track === "premium" && mode !== "plus") {
		return refuse("The premium column comes with Renown Plus", 403);
	}
	if (reward.level > EXAMPLE_LEVEL) {
		return refuse(`Reach level ${reward.level} first`, 409);
	}
	claimed.add(reward.id);
	return ok(state());
}
