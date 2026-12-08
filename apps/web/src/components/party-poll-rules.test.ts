import { describe, expect, test } from "bun:test";
import type { PartyStatus } from "@renown/game-data";

import {
	FAILED_MAX_MS,
	nextPartyPoll,
	PARTY_MISSING_MS,
	partyOutcome,
} from "./party-poll-rules";
import { PARTY_POLL_BUSY_MS, PARTY_POLL_IDLE_MS } from "./party-roster";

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
});
