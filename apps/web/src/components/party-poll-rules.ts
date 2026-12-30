// When the party desk is asked again (use-party-poll.ts). A known state is
// told once and never asked again on this page: signed out (401) and an
// account without Steam (STEAM_REQUIRED). An API without parties (404) is
// asked again only much later. A real failure (no answer, 5xx) backs off,
// doubling from the usual wait (busy or idle) up to FAILED_MAX_MS. A hidden
// tab asks only for a merc in the queue (mayAskParty).

import type { PartyStatus } from "@renown/game-data";

import type { PartyAnswer } from "./party-request";
import {
	PARTY_POLL_BUSY_MS,
	PARTY_POLL_IDLE_MS,
	partyPollDelay,
} from "./party-roster";

/** An API from before parties answers 404. Ask again only much later. */
export const PARTY_MISSING_MS = 5 * 60_000;
/** The longest wait after failures in a row. */
export const FAILED_MAX_MS = 2 * 60_000;

export type PartyOutcome =
	| { kind: "status"; status: PartyStatus }
	| { kind: "guest" }
	| { kind: "no-steam" }
	| { kind: "missing" }
	| { kind: "failed" };

/**
 * Whether the page asks the party desk now. A merc in the queue waits in
 * another tab or window, and the API passes over a ticket nobody asked about
 * for 30 seconds, so their hidden tab goes on asking. A hidden tab also asks
 * once when the API says something changed (`pushed`): the leader may have
 * started the queue.
 */
export function mayAskParty(ask: {
	hidden: boolean;
	pushed: boolean;
	queued: boolean;
}): boolean {
	return !ask.hidden || ask.queued || ask.pushed;
}

/** What one answer of the party desk means for the poll. */
export function partyOutcome(answer: PartyAnswer | null): PartyOutcome {
	if (!answer) {
		return { kind: "failed" };
	}
	if (answer.kind === "status") {
		return { kind: "status", status: answer.status };
	}
	if (answer.feature) {
		return { kind: "no-steam" };
	}
	if (answer.httpStatus === 401) {
		return { kind: "guest" };
	}
	return answer.httpStatus === 404 ? { kind: "missing" } : { kind: "failed" };
}

/**
 * Milliseconds until the next ask, or null when this page never asks again.
 * `failures` counts the failed asks in a row, this one included; `fast`
 * is true while the party on screen is busy (party-roster.ts).
 */
export function nextPartyPoll(
	outcome: PartyOutcome,
	failures: number,
	fast: boolean
): number | null {
	switch (outcome.kind) {
		case "status":
			return partyPollDelay(outcome.status);
		case "guest":
		case "no-steam":
			return null;
		case "missing":
			return PARTY_MISSING_MS;
		default:
			return Math.min(
				(fast ? PARTY_POLL_BUSY_MS : PARTY_POLL_IDLE_MS) *
					2 ** Math.max(0, failures - 1),
				FAILED_MAX_MS
			);
	}
}
