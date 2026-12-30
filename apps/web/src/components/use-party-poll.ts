"use client";

// The party answer, asked for again and again: every 4 seconds while
// something is going on (other members, invites, a queue), every 15 seconds
// otherwise, and at once when the API says the party, an invite or the queue
// changed (presence-push.ts). A hidden tab asks only while its merc is in the
// queue, or when the API says so. When to ask again after a known state or a
// failure is party-poll-rules.ts.

import type { PartyStatus } from "@renown/game-data";
import { type Dispatch, type SetStateAction, useEffect } from "react";

import {
	mayAskParty,
	newerParty,
	nextPartyPoll,
	partyOutcome,
} from "./party-poll-rules";
import { askPartyDesk } from "./party-request";
import { PARTY_POLL_BUSY_MS, partyPollDelay } from "./party-roster";
import type { PartyAvailability } from "./party-state";
import {
	onPresenceChange,
	onQueueChange,
	usePresencePush,
} from "./presence-push";
import { useInputIdle } from "./use-input-idle";

/** Polls the party desk while `enabled`, into `setStatus` and `setAvailability`. */
export function usePartyPoll(
	enabled: boolean,
	status: PartyStatus | null,
	setStatus: Dispatch<SetStateAction<PartyStatus | null>>,
	setAvailability: Dispatch<SetStateAction<PartyAvailability>>
): void {
	const isIdle = useInputIdle();
	const fast = partyPollDelay(status) === PARTY_POLL_BUSY_MS;
	const queued = Boolean(status?.queue);
	// The party desk answers a merc with Steam only, so its Steam ID is the
	// one the presence push may follow.
	usePresencePush(enabled ? status?.me.steamId || null : null);
	useEffect(() => {
		if (!enabled) {
			return;
		}
		const controller = new AbortController();
		let timer: number | undefined;
		let stopped = false;
		let failures = 0;
		let turn = 0;
		async function load(pushed = false) {
			window.clearTimeout(timer);
			turn += 1;
			const mine = turn;
			const hidden = document.visibilityState === "hidden";
			if (stopped || !mayAskParty({ hidden, pushed, queued })) {
				return;
			}
			let answer: Awaited<ReturnType<typeof askPartyDesk>> | null = null;
			try {
				// An idle site says so: an idle leader hands the lead on.
				const query = isIdle() ? "?idle=1" : "";
				answer = await askPartyDesk(query, undefined, controller.signal);
			} catch (error) {
				if (error instanceof Error && error.name === "AbortError") {
					return;
				}
			}
			// A push came while this was on its way: the ask it started knows
			// more, and sets the next one.
			if (mine !== turn) {
				return;
			}
			const outcome = partyOutcome(answer);
			failures = outcome.kind === "failed" ? failures + 1 : 0;
			if (outcome.kind === "status") {
				const next = outcome.status;
				setStatus((current) => newerParty(current, next));
				setAvailability("ready");
			} else if (outcome.kind === "failed") {
				// A failed poll keeps the last party on screen.
				setAvailability((current) =>
					current === "ready" ? current : "unavailable"
				);
			} else {
				setStatus(null);
				setAvailability(
					outcome.kind === "missing" ? "unavailable" : outcome.kind
				);
			}
			const wait = nextPartyPoll(outcome, failures, fast);
			if (wait === null) {
				stopped = true;
				return;
			}
			timer = window.setTimeout(ask, wait);
		}
		const ask = () => void load();
		ask();
		document.addEventListener("visibilitychange", ask);
		const stopPresence = onPresenceChange(ask);
		const stopQueue = onQueueChange(() => void load(true));
		return () => {
			controller.abort();
			window.clearTimeout(timer);
			document.removeEventListener("visibilitychange", ask);
			stopPresence();
			stopQueue();
		};
	}, [enabled, fast, isIdle, queued, setAvailability, setStatus]);
}
