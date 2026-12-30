// Surge events in the mock API (see dev-mock-api.ts and game-data
// surges.ts). EXAMPLE DATA ONLY: the times are made up for previews, counted
// from the moment the mock starts, so the clocks tick. Nothing of it may
// reach the app.
//
//   MOCK_SURGE=next        (default) a Double XP Rush starts in 13:55, an
//                          Overcharge Storm an hour after it
//   MOCK_SURGE=on          a Double XP Rush is on, 4:12 of its 5 minutes left
//   MOCK_SURGE=storm       an Overcharge Storm is on, 11:40 of its 15 left
//   MOCK_SURGE=storm-next  an Overcharge Storm starts in 1 h 05 min
//   MOCK_SURGE=none        nothing on and nothing planned
//   MOCK_SURGE=closed      answer 404, as an API from before surge events
//   MOCK_REMIND=failed     the "Remind me" switch does not load or save

import type { Surge, SurgesAnswer } from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";
import { HOUR, MINUTE } from "./dev-mock/time";

const mode = process.env.MOCK_SURGE ?? "next";
const SECOND = 1000;
const started = Date.now();

/** One event, `startsIn` milliseconds after the mock started. */
function surge(
	id: string,
	kind: Surge["kind"],
	startsIn: number,
	minutes: number
): Surge {
	return {
		endsAt: new Date(started + startsIn + minutes * MINUTE).toISOString(),
		flash: false,
		id,
		kind,
		startsAt: new Date(started + startsIn).toISOString(),
	};
}

const RUSH_SOON = 13 * MINUTE + 55 * SECOND;

const PLANS: Record<string, readonly Surge[]> = {
	next: [
		surge("dxp-20260101-1", "double_xp", RUSH_SOON, 5),
		surge("ocs-20260101-1", "overcharge", RUSH_SOON + HOUR, 15),
	],
	none: [],
	on: [
		surge("dxp-20260101-1", "double_xp", -48 * SECOND, 5),
		surge("ocs-20260101-1", "overcharge", HOUR, 15),
	],
	storm: [
		surge("ocs-20260101-1", "overcharge", -(3 * MINUTE + 20 * SECOND), 15),
		surge("dxp-20260101-1", "double_xp", HOUR, 5),
	],
	"storm-next": [
		surge("ocs-20260101-1", "overcharge", HOUR + 5 * MINUTE, 15),
		surge("dxp-20260101-1", "double_xp", 3 * HOUR, 5),
	],
};

let isReminded = false;

async function handleRemind(
	request: Request,
	signedIn: boolean
): Promise<MockAnswer> {
	if (!signedIn) {
		return refuse("Sign in first", 401);
	}
	if (process.env.MOCK_REMIND === "failed") {
		return refuse("Surge events are not available right now", 503);
	}
	if (request.method === "POST") {
		isReminded = (await readJsonBody(request)).on === true;
	}
	return ok({ on: isReminded });
}

export async function handleMockSurges(
	request: Request,
	signedIn: boolean
): Promise<MockAnswer | null> {
	const { pathname } = new URL(request.url);
	if (pathname === "/api/renown/surges/remind") {
		return await handleRemind(request, signedIn);
	}
	if (pathname !== "/api/renown/surges") {
		return null;
	}
	const plan = PLANS[mode];
	if (!plan) {
		return refuse("Not found", 404);
	}
	const now = Date.now();
	const answer: SurgesAnswer = {
		active:
			plan.find(
				(event) =>
					Date.parse(event.startsAt) <= now && now < Date.parse(event.endsAt)
			) ?? null,
		now: new Date(now).toISOString(),
		upcoming: plan.filter((event) => Date.parse(event.startsAt) > now),
	};
	return ok(answer);
}
