"use client";

// The player's live ping to each region, sent to the party API while the
// player is in a party with others or in the queue: the queue seats the party
// by every member's own ping limit (game-data matchmaking-settings.ts), and
// the party sees whose limit blocks a match. One report every
// PING_REPORT_EVERY_MS, the pace the API takes them at; the start of a queue
// carries the leader's pings itself (use-party.ts). Nothing is sent alone and
// out of the queue.

import { env } from "@renown/env/web";
import { PING_REPORT_EVERY_MS } from "@renown/game-data";
import { useEffect } from "react";

import type { PartyState } from "./use-party";
import { regionPingsNow, useRegionPings } from "./use-region-ping";

async function report() {
	const pings = regionPingsNow();
	if (!Object.values(pings).some((ms) => typeof ms === "number")) {
		return;
	}
	try {
		await fetch(new URL("/api/renown/party/ping", env.NEXT_PUBLIC_SERVER_URL), {
			body: JSON.stringify({ pings }),
			cache: "no-store",
			credentials: "include",
			headers: { "Content-Type": "application/json" },
			method: "POST",
		});
	} catch {
		// The next report tries again; the party keeps the last pings meanwhile.
	}
}

export function usePartyPings(party: PartyState) {
	const status = party.status;
	const active = Boolean(
		status && (status.queue || (status.party?.members.length ?? 1) > 1)
	);
	// Measure while it matters, so a report has numbers.
	useRegionPings(active);
	useEffect(() => {
		if (!active) {
			return;
		}
		// The first round needs a moment; then the steady pace. The start of
		// a queue carries pings too, and the API takes one report per 10
		// seconds, so the first comes after that (#90: 429s at 8 seconds).
		const first = window.setTimeout(() => void report(), 12_000);
		const every = window.setInterval(() => {
			if (document.visibilityState === "visible") {
				void report();
			}
		}, PING_REPORT_EVERY_MS);
		return () => {
			window.clearTimeout(first);
			window.clearInterval(every);
		};
	}, [active]);
}
