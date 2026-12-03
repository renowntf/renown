"use client";

// Today's honours: GET /api/renown/honors (see game-data honors.ts). One
// fetch is shared by every board and badge on the page, and refreshed once a
// minute so a new day's holders show without a reload. Null until, or
// unless, the API answers.

import { type HonorsAnswer, parseHonors } from "@renown/game-data";
import { env } from "@renown/env/web";
import { useEffect, useState } from "react";

const REFRESH_MS = 60_000;
let shared: { at: number; promise: Promise<HonorsAnswer | null> } | null = null;

function loadHonors(): Promise<HonorsAnswer | null> {
	const now = Date.now();
	if (shared && now - shared.at < REFRESH_MS) {
		return shared.promise;
	}
	const promise = fetch(
		new URL("/api/renown/honors", env.NEXT_PUBLIC_SERVER_URL)
	)
		.then((response) => (response.ok ? response.json() : null))
		.then(parseHonors)
		.catch(() => null);
	shared = { at: now, promise };
	return promise;
}

export function useHonors(): HonorsAnswer | null {
	const [answer, setAnswer] = useState<HonorsAnswer | null>(null);
	useEffect(() => {
		let live = true;
		const read = () =>
			loadHonors().then((next) => {
				if (live) {
					setAnswer(next);
				}
			});
		read();
		const timer = window.setInterval(read, REFRESH_MS);
		return () => {
			live = false;
			window.clearInterval(timer);
		};
	}, []);
	return answer;
}
