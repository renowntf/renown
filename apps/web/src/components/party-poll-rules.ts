// When the party desk is asked again (use-party-poll.ts). A known state is
// told once and never asked again on this page: signed out (401) and an
// account without Steam (STEAM_REQUIRED). An API without parties (404) is
// asked again only much later. A real failure (no answer, 5xx) backs off,
// doubling from the usual wait (busy or idle) up to FAILED_MAX_MS. A hidden
// tab asks only for a merc in the queue or in a party, or until it knows
// whether its merc is in one (mayAskParty).

import type { PartyStatus } from "@renown/game-data";

import type { PartyAnswer } from "./party-request";
import {
	PARTY_POLL_BUSY_MS,
	PARTY_POLL_HIDDEN_MS,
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
 * for 30 seconds, so their hidden tab goes on asking. So does the hidden tab
 * of a merc in a party (`inParty`), or the party drops them after 5 minutes
 * (#791): one alone may have sent an invite or a link that a friend opens
 * later. A page that went out of sight before its first answer does not know
 * yet (`known`), so it asks until it does. A hidden tab also asks once when
 * the API says something changed (`pushed`): the leader may have started the
 * queue.
 */
export function mayAskParty(ask: {
	hidden: boolean;
	inParty: boolean;
	known: boolean;
	pushed: boolean;
	queued: boolean;
}): boolean {
	return !(ask.hidden && ask.known) || ask.queued || ask.inParty || ask.pushed;
}

/** The merc is in a party with others. */
export function inPartyWithOthers(status: PartyStatus | null): boolean {
	return (status?.party?.members.length ?? 0) > 1;
}

/**
 * The page says it is closing only when a party would wait for this merc in
 * the queue. The API then lets the party play on without them.
 */
export function saysClosing(status: PartyStatus | null): boolean {
	return Boolean(status?.queue) && inPartyWithOthers(status);
}

/** A hidden tab outside the queue only shows that its merc is still here. */
export function hiddenWait(
	wait: number,
	tab: { hidden: boolean; queued: boolean }
): number {
	return tab.hidden && !tab.queued
		? Math.max(wait, PARTY_POLL_HIDDEN_MS)
		: wait;
}

/** An answer older than the one on screen by more than this is no late one:
 * the API's clock was set back. */
const LATE_MAX_MS = 60_000;

/**
 * The party to show when an answer comes in. A poll that was on its way while
 * the merc kicked, promoted or readied up can arrive after the answer to that
 * action, and must not put the party of before back on screen (#418). The API
 * dates every answer (`generatedAt`).
 */
export function newerParty(
	current: PartyStatus | null,
	next: PartyStatus
): PartyStatus {
	const late =
		Date.parse(current?.generatedAt ?? "") - Date.parse(next.generatedAt);
	return current && late > 0 && late < LATE_MAX_MS ? current : next;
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
