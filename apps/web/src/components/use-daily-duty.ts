"use client";

// Daily duty (game-data daily-duty.ts) for the signed-in merc:
//   GET  /api/renown/daily-duty    the card
//   POST /api/renown/daily-duty    punches in for today
// Both answer with the whole card. Clearing a wave in game also punches the
// day; the API decides, the site only asks. So the card is read again when
// the merc comes back to the page, and when a new day starts at 00:00 UTC. A
// malformed answer never reaches the screen (daily-duty-card.ts). An account
// without Steam gets `steam` (lib/steam-required.ts).

import { env } from "@renown/env/web";
import type { DailyDuty } from "@renown/game-data";
import { useCallback, useEffect, useRef, useState } from "react";

import { nextDailyReset } from "./contract-rotation";
import {
	type DutyCardReader,
	type DutyState,
	dutyCardReader,
	NO_DUTY,
} from "./daily-duty-card";
import { atSiteTime, siteNow } from "./site-clock";

const PATH = "/api/renown/daily-duty";
/** A moment after the hour, so the API has turned the day too. */
const DAY_TURN_MS = 3000;

export interface DailyDutyOnPage extends DutyState {
	/** The card after the punch, or null when it failed. */
	punch: () => Promise<DailyDuty | null>;
	refresh: () => void;
}

export function useDailyDuty(authenticated: boolean): DailyDutyOnPage {
	const [state, setState] = useState<DutyState>(NO_DUTY);
	const reader = useRef<DutyCardReader | null>(null);

	useEffect(() => {
		setState(NO_DUTY);
		if (!authenticated) {
			return;
		}
		const card = dutyCardReader(
			(method) =>
				fetch(new URL(PATH, env.NEXT_PUBLIC_SERVER_URL), {
					cache: "no-store",
					credentials: "include",
					method,
				}),
			setState
		);
		reader.current = card;
		const read = () => {
			card.read().catch(() => undefined);
		};
		const onShow = () => {
			if (document.visibilityState === "visible") {
				read();
			}
		};
		let stopWaiting: () => void = () => undefined;
		const waitForDay = () => {
			stopWaiting = atSiteTime(
				Date.parse(nextDailyReset(siteNow())) + DAY_TURN_MS,
				() => {
					read();
					waitForDay();
				}
			);
		};
		read();
		waitForDay();
		document.addEventListener("visibilitychange", onShow);
		return () => {
			card.stop();
			reader.current = null;
			stopWaiting();
			document.removeEventListener("visibilitychange", onShow);
		};
	}, [authenticated]);

	const punch = useCallback(
		async () => (await reader.current?.punch()) ?? null,
		[]
	);
	const refresh = useCallback(() => {
		reader.current?.read().catch(() => undefined);
	}, []);

	return { ...state, punch, refresh };
}
