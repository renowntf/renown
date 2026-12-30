// The merc's daily duty card as a page holds it (use-daily-duty.ts), with no
// React: what is asked, which answer counts, and what a failure leaves on
// screen.

import type { DailyDuty } from "@renown/game-data";
import { DUTY_MAX_REROLLS, DUTY_MAX_SLIPS } from "@renown/game-data";

import { type SteamFeature, steamRequiredIn } from "@/lib/steam-required";

function whole(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0
		? Math.floor(value)
		: 0;
}

export function parseDailyDuty(value: unknown): DailyDuty | null {
	if (!(value && typeof value === "object")) {
		return null;
	}
	const answer = value as Record<string, unknown>;
	if (typeof answer.streak !== "number" || typeof answer.today !== "boolean") {
		return null;
	}
	const boost = answer.boostUntil;
	return {
		best: whole(answer.best),
		boostUntil:
			typeof boost === "string" && !Number.isNaN(Date.parse(boost))
				? boost
				: null,
		rerolls: Math.min(whole(answer.rerolls), DUTY_MAX_REROLLS),
		slips: Math.min(whole(answer.slips), DUTY_MAX_SLIPS),
		streak: whole(answer.streak),
		today: answer.today,
		todayBy:
			answer.todayBy === "game" || answer.todayBy === "site"
				? answer.todayBy
				: null,
		total: whole(answer.total),
	};
}

export interface DutyState {
	busy: boolean;
	duty: DailyDuty | null;
	/** The last ask failed and there is no card to show. */
	failed: boolean;
	steam: SteamFeature | null;
}

export const NO_DUTY: DutyState = {
	busy: false,
	duty: null,
	failed: false,
	steam: null,
};

export interface DutyCardReader {
	/** Punches in for today: the card after it, or null when it failed. */
	punch: () => Promise<DailyDuty | null>;
	read: () => Promise<void>;
	/** The page is gone: no answer counts any more. */
	stop: () => void;
}

/** Reads and punches one merc's card. `ask` sends the request, `show` puts
 * the state on screen. */
export function dutyCardReader(
	ask: (method: "GET" | "POST") => Promise<Response>,
	show: (state: DutyState) => void
): DutyCardReader {
	let state = NO_DUTY;
	let stopped = false;
	/** Counts asks and punches: only the newest one's answer is shown. */
	let turn = 0;
	const put = (patch: Partial<DutyState>) => {
		if (!stopped) {
			state = { ...state, ...patch };
			show(state);
		}
	};

	async function read(): Promise<void> {
		// A punch under way answers with the card itself.
		if (state.busy) {
			return;
		}
		turn += 1;
		const mine = turn;
		if (state.failed) {
			put({ failed: false });
		}
		let duty: DailyDuty | null = null;
		let steam: SteamFeature | null = null;
		try {
			const response = await ask("GET");
			steam = await steamRequiredIn(response);
			duty = parseDailyDuty(response.ok ? await response.json() : null);
		} catch {
			// No connection: a failure like any other.
		}
		if (mine !== turn) {
			return;
		}
		if (duty || steam) {
			put({ duty, steam });
		} else if (!(state.duty || state.steam)) {
			// A bad answer after a good one keeps the good one on screen.
			put({ failed: true });
		}
	}

	async function punch(): Promise<DailyDuty | null> {
		if (state.busy) {
			return null;
		}
		turn += 1;
		put({ busy: true });
		let duty: DailyDuty | null = null;
		try {
			const response = await ask("POST");
			duty = parseDailyDuty(response.ok ? await response.json() : null);
		} catch {
			// No connection: the card stays as it was.
		}
		put(duty ? { busy: false, duty } : { busy: false });
		return duty;
	}

	return {
		punch,
		read,
		stop: () => {
			stopped = true;
		},
	};
}
