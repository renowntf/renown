"use client";

// The surge plan for the lobby: the Double XP Rush or Overcharge Storm on
// every server now, and what starts next. The same plan the game servers
// read, from GET /api/renown/surges, asked again every 30 seconds. The
// ticket and the phone's flag (surge-ticket.tsx) tick each second in between
// on the API's time.

import { env } from "@renown/env/web";
import { parseSurgesAnswer, type SurgesAnswer } from "@renown/game-data";
import { useEffect, useState } from "react";

const PATH = "/api/renown/surges";
const ASK_EVERY_MS = 30_000;
const TIMEOUT_MS = 8000;

export interface HeldSurges {
	answer: SurgesAnswer;
	/** The API's clock minus this browser's, when the answer came. */
	skew: number;
}

export function useSurges(): HeldSurges | null {
	const [held, setHeld] = useState<HeldSurges | null>(null);
	useEffect(() => {
		let live = true;
		const ask = () => {
			fetch(new URL(PATH, env.NEXT_PUBLIC_SERVER_URL), {
				signal: AbortSignal.timeout(TIMEOUT_MS),
			})
				.then(async (response) =>
					parseSurgesAnswer(response.ok ? await response.json() : null)
				)
				.then((answer) => {
					if (live && answer) {
						const skew = Date.parse(answer.now) - Date.now();
						setHeld({ answer, skew: Number.isFinite(skew) ? skew : 0 });
					}
				})
				.catch(() => {
					// The last answer stands until the next ask.
				});
		};
		ask();
		const timer = window.setInterval(ask, ASK_EVERY_MS);
		return () => {
			live = false;
			window.clearInterval(timer);
		};
	}, []);
	return held;
}

/** This browser's clock, ticking each second. */
export function useSecond(): number {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = window.setInterval(() => setNow(Date.now()), 1000);
		return () => window.clearInterval(timer);
	}, []);
	return now;
}
