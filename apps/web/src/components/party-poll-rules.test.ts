import { describe, expect, test } from "bun:test";
import type { PartyStatus } from "@renown/game-data";

import {
	FAILED_MAX_MS,
	hiddenWait,
	inPartyWithOthers,
	mayAskParty,
	newerParty,
	nextPartyPoll,
	PARTY_MISSING_MS,
	partyOutcome,
	saysClosing,
} from "./party-poll-rules";
import {
	PARTY_POLL_BUSY_MS,
	PARTY_POLL_HIDDEN_MS,
	PARTY_POLL_IDLE_MS,
} from "./party-roster";

// R-30: a known state of the party desk is told once and never asked again;
// a real failure backs off.

const SOLO = {
	invites: [],
	party: null,
	queue: null,
} as unknown as PartyStatus;

describe("party poll", () => {
	test("an account without Steam is asked once", () => {
		const outcome = partyOutcome({
			error: "Link your Steam account to use parties.",
			feature: "party",
			httpStatus: 409,
			kind: "refused",
		});
		expect(outcome).toEqual({ kind: "no-steam" });
		expect(nextPartyPoll(outcome, 0, false)).toBeNull();
	});

	test("a guest is asked once", () => {
		const outcome = partyOutcome({
			error: "x",
			httpStatus: 401,
			kind: "refused",
		});
		expect(nextPartyPoll(outcome, 0, false)).toBeNull();
	});

	test("an API without parties is asked again only much later", () => {
		const outcome = partyOutcome({
			error: "x",
			httpStatus: 404,
			kind: "refused",
		});
		expect(nextPartyPoll(outcome, 0, false)).toBe(PARTY_MISSING_MS);
	});

	test("a party answer keeps the usual wait", () => {
		const outcome = partyOutcome({ kind: "status", status: SOLO });
		expect(nextPartyPoll(outcome, 0, false)).toBe(PARTY_POLL_IDLE_MS);
	});

	test("failures back off, doubling up to the cap", () => {
		const failed = partyOutcome(null);
		expect(failed).toEqual({ kind: "failed" });
		expect(
			[1, 2, 3, 4, 5].map((count) => nextPartyPoll(failed, count, false))
		).toEqual([15_000, 30_000, 60_000, FAILED_MAX_MS, FAILED_MAX_MS]);
		expect(nextPartyPoll(failed, 1, true)).toBe(PARTY_POLL_BUSY_MS);
		const refused = partyOutcome({
			error: "x",
			httpStatus: 503,
			kind: "refused",
		});
		expect(nextPartyPoll(refused, 2, false)).toBe(30_000);
	});

	test("a hidden tab goes on asking while its merc is in the queue", () => {
		const hidden = {
			hidden: true,
			inParty: false,
			known: true,
			pushed: false,
			queued: false,
		};
		expect(mayAskParty({ ...hidden, hidden: false })).toBe(true);
		expect(mayAskParty(hidden)).toBe(false);
		// Without it the ticket is passed over after 30 seconds.
		expect(mayAskParty({ ...hidden, queued: true })).toBe(true);
		// The leader started the queue: the API told this tab.
		expect(mayAskParty({ ...hidden, pushed: true })).toBe(true);
		// Or the party drops them as away (#791), also a merc alone in it: the
		// invite link they copied would die.
		expect(mayAskParty({ ...hidden, inParty: true })).toBe(true);
		// Out of sight before the first answer: it may be in a party.
		expect(mayAskParty({ ...hidden, known: false })).toBe(true);
	});

	test("a hidden tab outside the queue asks every 30 seconds", () => {
		const busy = PARTY_POLL_BUSY_MS;
		expect(hiddenWait(busy, { hidden: true, queued: false })).toBe(
			PARTY_POLL_HIDDEN_MS
		);
		expect(hiddenWait(busy, { hidden: true, queued: true })).toBe(busy);
		expect(hiddenWait(busy, { hidden: false, queued: false })).toBe(busy);
		// A longer wait after failures stays.
		expect(hiddenWait(FAILED_MAX_MS, { hidden: true, queued: false })).toBe(
			FAILED_MAX_MS
		);
	});

	test("only a page whose party waits in the queue says it closes", () => {
		const partyOf = (size: number, queue: unknown) =>
			({
				...SOLO,
				party: { members: Array.from({ length: size }, () => ({})) },
				queue,
			}) as unknown as PartyStatus;
		expect(saysClosing(null)).toBe(false);
		expect(saysClosing(SOLO)).toBe(false);
		expect(saysClosing(partyOf(1, {}))).toBe(false);
		expect(saysClosing(partyOf(2, null))).toBe(false);
		expect(saysClosing(partyOf(2, {}))).toBe(true);
		expect(inPartyWithOthers(partyOf(1, null))).toBe(false);
		expect(inPartyWithOthers(partyOf(2, null))).toBe(true);
	});

	test("a poll that comes in after a newer action does not undo it", () => {
		const at = (generatedAt: string) => ({ ...SOLO, generatedAt });
		const polled = at("2026-12-30T10:00:00.000Z");
		const acted = at("2026-12-30T10:00:00.200Z");
		expect(newerParty(null, polled)).toBe(polled);
		expect(newerParty(polled, acted)).toBe(acted);
		// The poll was sent before the action and answered after it.
		expect(newerParty(acted, polled)).toBe(acted);
		// The API's clock was set back: its answers count again.
		const setBack = at("2026-12-30T09:00:00.000Z");
		expect(newerParty(acted, setBack)).toBe(setBack);
	});
});
