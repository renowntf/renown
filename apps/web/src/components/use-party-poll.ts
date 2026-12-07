"use client";

// The party answer, asked for again and again: every 4 seconds while
// something is going on (other members, invites, a queue), every 15 seconds
// otherwise, never while the tab is hidden, and only every 5 minutes from an
// API without parties. An account without Steam is told once and never asked
// again (lib/steam-required.ts).

import type { PartyStatus } from "@renown/game-data";
import { type Dispatch, type SetStateAction, useEffect } from "react";

import { askPartyDesk } from "./party-request";
import { PARTY_POLL_BUSY_MS, partyPollDelay } from "./party-roster";
import type { PartyAvailability } from "./party-state";
import { useInputIdle } from "./use-input-idle";

/** An API from before parties answers 404. Ask again only much later. */
const PARTY_MISSING_MS = 5 * 60_000;

/** Polls the party desk while `enabled`, into `setStatus` and `setAvailability`. */
export function usePartyPoll(
	enabled: boolean,
	status: PartyStatus | null,
	setStatus: Dispatch<SetStateAction<PartyStatus | null>>,
	setAvailability: Dispatch<SetStateAction<PartyAvailability>>
): void {
	const isIdle = useInputIdle();
	const fast = partyPollDelay(status) === PARTY_POLL_BUSY_MS;
	useEffect(() => {
		if (!enabled) {
			return;
		}
		const controller = new AbortController();
		let timer: number | undefined;
		let known = false;
		async function load() {
			window.clearTimeout(timer);
			if (known || document.visibilityState === "hidden") {
				return;
			}
			let wait = fast ? PARTY_POLL_BUSY_MS : partyPollDelay(null);
			try {
				// An idle site says so: an idle leader hands the lead on.
				const query = isIdle() ? "?idle=1" : "";
				const answer = await askPartyDesk(query, undefined, controller.signal);
				if (answer.kind === "status") {
					setStatus(answer.status);
					setAvailability("ready");
					wait = partyPollDelay(answer.status);
				} else if (answer.httpStatus === 401) {
					setStatus(null);
					setAvailability("guest");
				} else if (answer.feature) {
					setStatus(null);
					setAvailability("no-steam");
					known = true;
					return;
				} else if (answer.httpStatus === 404) {
					setStatus(null);
					setAvailability("unavailable");
					wait = PARTY_MISSING_MS;
				} else {
					// A failed poll keeps the last party on screen.
					setAvailability((current) =>
						current === "ready" ? current : "unavailable"
					);
				}
			} catch (error) {
				if (error instanceof Error && error.name === "AbortError") {
					return;
				}
				setAvailability((current) =>
					current === "ready" ? current : "unavailable"
				);
			}
			timer = window.setTimeout(load, wait);
		}
		void load();
		document.addEventListener("visibilitychange", load);
		return () => {
			controller.abort();
			window.clearTimeout(timer);
			document.removeEventListener("visibilitychange", load);
		};
	}, [enabled, fast, isIdle, setAvailability, setStatus]);
}
