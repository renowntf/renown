// Streak rewards in the mock API: the Squad Banner on the daily duty card
// (see dev-mock-api.ts, dev-mock-daily-duty.ts and game-data daily-duty.ts).
// EXAMPLE DATA ONLY: the example merc's pocket is made up for previews.
// Nothing of it may reach the app.
//
// It answers the card itself, so it has to run before handleMockDailyDuty:
// it asks that mock for the card and adds `banners` and `bannerPlanted`.
//
//   MOCK_BANNER=ready     (default) two banners held, none planted
//   MOCK_BANNER=planted   one planted for the next mission, one more held
//   MOCK_BANNER=none      no banners held
//   MOCK_BANNER=old       an API from before the banner: the card leaves the
//                         fields out and the plant answers 404
//   MOCK_BANNER_FLY_MS=20000   a planted banner flies (the next mission
//                         starts) this long after it went up; unset, never
//
//   POST /api/renown/daily-duty/banner   the whole card, or 409 { error }
// A punch on day 14 of a card pays one more banner, as the API does.

import {
	DUTY_CARD_DAYS,
	DUTY_MAX_BANNERS,
	DUTY_STREAK_REWARDS,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, refuse } from "./dev-mock/answer";
import { handleMockDailyDuty } from "./dev-mock-daily-duty";

const mode = process.env.MOCK_BANNER ?? "ready";
const flyMs = Number(process.env.MOCK_BANNER_FLY_MS ?? "");

const CARD = "/api/renown/daily-duty";
const BANNER = "/api/renown/daily-duty/banner";
const BANNER_DAY =
	DUTY_STREAK_REWARDS.find((entry) => entry.kind === "banner")?.day ?? 14;

const START_BANNERS: Readonly<Record<string, number>> = { none: 0, planted: 1 };
let banners = START_BANNERS[mode] ?? 2;
let plantedAt: number | null = mode === "planted" ? Date.now() : null;

/** The planted banner flies once its mission has started. */
function fly() {
	if (
		plantedAt !== null &&
		Number.isFinite(flyMs) &&
		flyMs > 0 &&
		Date.now() - plantedAt >= flyMs
	) {
		plantedAt = null;
	}
}

function withPocket(answer: MockAnswer): MockAnswer {
	if (
		mode === "old" ||
		answer.status !== 200 ||
		!answer.body ||
		typeof answer.body !== "object"
	) {
		return answer;
	}
	return ok({ ...answer.body, bannerPlanted: plantedAt !== null, banners });
}

function streakOf(answer: MockAnswer | null): number {
	const body = answer?.body as { streak?: unknown } | undefined;
	return typeof body?.streak === "number" ? body.streak : 0;
}

export function handleMockStreakRewards(
	request: Request,
	signedIn: boolean
): MockAnswer | null {
	const url = new URL(request.url);
	if (url.pathname !== CARD && url.pathname !== BANNER) {
		return null;
	}
	fly();
	const readCard = () =>
		handleMockDailyDuty(new Request(new URL(CARD, url).href), signedIn);

	if (url.pathname === CARD) {
		if (request.method !== "POST") {
			const card = handleMockDailyDuty(request, signedIn);
			return card ? withPocket(card) : null;
		}
		const before = streakOf(readCard());
		const card = handleMockDailyDuty(request, signedIn);
		const after = streakOf(card);
		if (after > before && ((after - 1) % DUTY_CARD_DAYS) + 1 === BANNER_DAY) {
			banners = Math.min(DUTY_MAX_BANNERS, banners + 1);
		}
		return card ? withPocket(card) : null;
	}

	// The plant.
	if (mode === "old") {
		return refuse("Not in the mock API", 404);
	}
	if (request.method !== "POST") {
		return refuse("Not in the mock API", 404);
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	if (plantedAt !== null) {
		return refuse("A banner is already planted for your next mission", 409);
	}
	if (banners <= 0) {
		return refuse("No Squad Banner to plant", 409);
	}
	const card = readCard();
	if (card?.status !== 200) {
		return card;
	}
	banners -= 1;
	plantedAt = Date.now();
	return withPocket(card);
}
