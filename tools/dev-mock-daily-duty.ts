// Daily duty in the mock API (see dev-mock-api.ts and game-data
// daily-duty.ts). EXAMPLE DATA ONLY: the example merc's card is made up for
// previews. Nothing of it may reach the app.
//
//   MOCK_DUTY=open     (default) a 6-day streak, today not punched yet, so
//                      today's punch is the 7-day star; one Late Slip held
//   MOCK_DUTY=done     today already punched in game, double XP running
//   MOCK_DUTY=new      no punches yet
//   MOCK_DUTY=closed   answer 404, as an API from before daily duty does

import type { DailyDuty } from "../packages/game-data/src/index";
import {
	DUTY_BOOST_HOURS,
	DUTY_CARD_BOOST_HOURS,
	DUTY_MAX_REROLLS,
	DUTY_MAX_SLIPS,
	DUTY_STREAK_REWARDS,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, refuse } from "./dev-mock/answer";
import { HOUR } from "./dev-mock/time";

const mode = process.env.MOCK_DUTY ?? "open";

let duty: DailyDuty =
	mode === "new"
		? {
				best: 0,
				boostUntil: null,
				rerolls: 0,
				slips: 0,
				streak: 0,
				today: false,
				todayBy: null,
				total: 0,
			}
		: mode === "done"
			? {
					best: 19,
					boostUntil: new Date(Date.now() + 9 * HOUR).toISOString(),
					rerolls: 2,
					slips: 2,
					streak: 12,
					today: true,
					todayBy: "game",
					total: 41,
				}
			: {
					best: 9,
					boostUntil: null,
					rerolls: 1,
					slips: 1,
					streak: 6,
					today: false,
					todayBy: null,
					total: 23,
				};

export function handleMockDailyDuty(
	request: Request,
	signedIn: boolean
): MockAnswer | null {
	const { pathname } = new URL(request.url);
	if (pathname !== "/api/renown/daily-duty") {
		return null;
	}
	if (mode === "closed") {
		return refuse("Not in the mock API", 404);
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	if (request.method === "POST" && !duty.today) {
		const streak = duty.streak + 1;
		const onCard = ((streak - 1) % 30) + 1;
		const star = DUTY_STREAK_REWARDS.find((entry) => entry.day === onCard);
		duty = {
			...duty,
			best: Math.max(duty.best, streak),
			boostUntil:
				star?.kind === "boost" || star?.kind === "title"
					? new Date(
							Date.now() +
								(star.kind === "title" ? DUTY_CARD_BOOST_HOURS : DUTY_BOOST_HOURS) *
									HOUR
						).toISOString()
					: duty.boostUntil,
			rerolls:
				star?.kind === "reroll"
					? Math.min(DUTY_MAX_REROLLS, duty.rerolls + 1)
					: duty.rerolls,
			slips:
				star?.kind === "slip"
					? Math.min(DUTY_MAX_SLIPS, duty.slips + 1)
					: duty.slips,
			streak,
			today: true,
			todayBy: "site",
			total: duty.total + 1,
		};
	}
	return ok(duty);
}
