"use client";

// The surge plan for the lobby: the Double XP Rush or Overcharge Storm on
// every server now, and what starts next. The same plan the game servers
// read, from GET /api/renown/surges. It is asked for once, then after each
// start and end (surge-ask.ts) and when the API says the plan changed
// (SURGES_EVENT on the event stream). The ticket and the phone's flag
// (surge-ticket.tsx) tick each second in between on the API's time.

import { env } from "@renown/env/web";
import {
	parseSurgesAnswer,
	SURGES_EVENT,
	type SurgesAnswer,
} from "@renown/game-data";
import { useEffect, useState } from "react";

import { followStream } from "../chat/event-stream";
import { nextSurgeAsk, SURGES_RETRY_MS } from "./surge-ask";

const PATH = "/api/renown/surges";
const TIMEOUT_MS = 8000;

export interface HeldSurges {
	answer: SurgesAnswer;
	/** The API's clock minus this browser's, when the answer came. */
	skew: number;
}

async function readSurges(): Promise<SurgesAnswer | null> {
	try {
		const response = await fetch(new URL(PATH, env.NEXT_PUBLIC_SERVER_URL), {
			// The browser may keep an answer for 15 seconds. After a change
			// that would be the plan from before it.
			cache: "no-cache",
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		return parseSurgesAnswer(response.ok ? await response.json() : null);
	} catch {
		return null;
	}
}

export function useSurges(): HeldSurges | null {
	const [held, setHeld] = useState<HeldSurges | null>(null);
	useEffect(() => {
		let live = true;
		let timer: number | undefined;
		let dueAt = 0;
		let turn = 0;
		async function ask() {
			window.clearTimeout(timer);
			turn += 1;
			const mine = turn;
			const answer = await readSurges();
			if (!live || mine !== turn) {
				return;
			}
			if (answer) {
				const skew = Date.parse(answer.now) - Date.now();
				setHeld({ answer, skew: Number.isFinite(skew) ? skew : 0 });
			}
			// Without an answer the last one stands until the next ask.
			const wait = answer
				? nextSurgeAsk(answer, Math.random())
				: SURGES_RETRY_MS;
			dueAt = Date.now() + wait;
			timer = window.setTimeout(ask, wait);
		}
		// A laptop that slept, or a tab the browser froze, wakes up late.
		const onVisible = () => {
			if (document.visibilityState === "visible" && Date.now() >= dueAt) {
				void ask();
			}
		};
		void ask();
		document.addEventListener("visibilitychange", onVisible);
		const unfollow = followStream({
			onEvent(event) {
				if (event.type === SURGES_EVENT) {
					void ask();
				}
			},
			onReset: () => void ask(),
			topics: ["surges"],
		});
		return () => {
			live = false;
			window.clearTimeout(timer);
			document.removeEventListener("visibilitychange", onVisible);
			unfollow();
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
