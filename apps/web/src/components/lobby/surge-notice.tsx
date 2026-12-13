"use client";

// The surge event in the lobby's Today list: the Double XP Rush or
// Overcharge Storm on every server now, with its time left, else the next
// one and when it starts. The same plan the game servers read, from GET
// /api/renown/surges, asked again every 30 seconds; the clock ticks each
// second in between on the API's time.

import { env } from "@renown/env/web";
import { parseSurgesAnswer, type SurgesAnswer } from "@renown/game-data";
import { useEffect, useState } from "react";

import { surgeLine } from "./surge-lines";

const PATH = "/api/renown/surges";
const ASK_EVERY_MS = 30_000;
const TIMEOUT_MS = 8000;

interface Held {
	answer: SurgesAnswer;
	/** The API's clock minus this browser's, when the answer came. */
	skew: number;
}

function useSurges(): Held | null {
	const [held, setHeld] = useState<Held | null>(null);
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

function useSecond(): number {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = window.setInterval(() => setNow(Date.now()), 1000);
		return () => window.clearInterval(timer);
	}, []);
	return now;
}

export function SurgeNotice() {
	const held = useSurges();
	const now = useSecond();
	const line = held ? surgeLine(held.answer, now + held.skew) : null;
	if (!line) {
		return null;
	}
	return (
		<section
			aria-label="Surge event"
			className="pl-event"
			data-kind={line.kind}
			data-state={line.state}
		>
			<span className="rn-tag rn-tag--gold">{line.tag}</span>
			<p>
				<b>{line.title}</b>
				{line.text}
			</p>
		</section>
	);
}
