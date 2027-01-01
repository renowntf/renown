import { describe, expect, test } from "bun:test";
import {
	EMPTY_POST_MATCH,
	type PostMatchRematch,
	type PostMatchState,
} from "@renown/game-data";

import {
	cardShows,
	HIDDEN_POLL_MS,
	IDLE_POLL_MS,
	LIVE_POLL_MS,
	movedOn,
	plainLine,
	pollDelay,
	postMatchView,
	readyBySteamId,
	secondsUntil,
	WINDOW_POLL_MS,
} from "./post-match-view";

// Example data only: made-up mercs and runs.

const RUN = {
	endedAt: "2026-12-08T12:00:00.000Z",
	playlistId: "missions",
	runId: "run-1",
} as const;

const AFTER_RUN: PostMatchState = {
	...EMPTY_POST_MATCH,
	queueAgain: { available: true, playlistId: "missions", reason: null },
	run: RUN,
};

const PENDING = {
	canCancel: true,
	dueAt: "2026-12-08T12:00:10.000Z",
	message: null,
	party: null,
	playlistId: "missions",
	state: "pending",
} as const;

const LOBBY: PostMatchRematch = {
	endsAt: "2026-12-08T12:01:00.000Z",
	id: "example-01:run-1",
	members: [
		{
			displayName: "Example Merc",
			image: null,
			leader: false,
			left: false,
			ready: true,
			stayed: false,
			steamId: "76561198000000001",
			you: true,
		},
		{
			displayName: "Example Engie",
			image: null,
			leader: false,
			left: true,
			ready: false,
			stayed: false,
			steamId: "76561198000000013",
			you: false,
		},
	],
	outcome: null,
	playlistId: "missions",
	ready: 1,
	state: "open",
	total: 1,
};

describe("the post-match view", () => {
	test("each answer names one state, in order", () => {
		expect(postMatchView(null, false)).toBe("off");
		expect(postMatchView(AFTER_RUN, true)).toBe("unlinked");
		expect(postMatchView({ ...AFTER_RUN, serversOpen: false }, false)).toBe(
			"closed"
		);
		expect(
			postMatchView({ ...AFTER_RUN, rematch: LOBBY, requeue: PENDING }, false)
		).toBe("rematch");
		expect(postMatchView({ ...AFTER_RUN, requeue: PENDING }, false)).toBe(
			"countdown"
		);
		expect(
			postMatchView(
				{
					...AFTER_RUN,
					queued: true,
					rematch: {
						...LOBBY,
						outcome: "Lobby queued, 2 mercs",
						state: "formed",
					},
				},
				false
			)
		).toBe("split");
		expect(postMatchView({ ...AFTER_RUN, queued: true }, false)).toBe("queued");
		expect(postMatchView(AFTER_RUN, false)).toBe("again");
		expect(postMatchView(EMPTY_POST_MATCH, false)).toBe("off");
	});

	test("a merc who skipped the ready check sees their own next match", () => {
		const skipped: PostMatchRematch = {
			...LOBBY,
			members: LOBBY.members.map((member) =>
				member.you ? { ...member, left: true, ready: false } : member
			),
		};
		expect(postMatchView({ ...AFTER_RUN, rematch: skipped }, false)).toBe(
			"again"
		);
		expect(
			postMatchView({ ...AFTER_RUN, rematch: skipped, requeue: PENDING }, false)
		).toBe("countdown");
		expect(
			postMatchView({ ...AFTER_RUN, queued: true, rematch: skipped }, false)
		).toBe("queued");
		// Once the check ends, its outcome line shows as for everyone.
		expect(
			postMatchView(
				{ ...AFTER_RUN, rematch: { ...skipped, state: "closed" } },
				false
			)
		).toBe("split");
	});

	test("the API's lobby lines read in the plate's own words", () => {
		expect(plainLine("Lobby queued, 4 mercs")).toBe("Queued together, 4 mercs");
		expect(plainLine("You left the lobby")).toBe("You skipped the ready check");
		expect(plainLine("The lobby went on without you")).toBe(
			"The others queued without you"
		);
		expect(plainLine("Servers are closed right now")).toBe(
			"Servers are closed right now"
		);
		expect(plainLine(null)).toBeNull();
	});

	test("seconds left round up and stop at zero", () => {
		const now = Date.parse("2026-12-08T12:00:00.200Z");
		expect(secondsUntil(PENDING.dueAt, now)).toBe(10);
		expect(secondsUntil(PENDING.dueAt, now + 20_000)).toBe(0);
		expect(secondsUntil(null, now)).toBeNull();
	});

	test("ready is keyed by Steam ID; a merc who left is not ready", () => {
		expect(readyBySteamId(LOBBY)).toEqual({
			"76561198000000001": true,
			"76561198000000013": false,
		});
		expect(readyBySteamId(null)).toEqual({});
	});

	test("asks every second while something counts down, slower otherwise", () => {
		expect(pollDelay({ ...AFTER_RUN, requeue: PENDING }, true)).toBe(
			LIVE_POLL_MS
		);
		expect(pollDelay(AFTER_RUN, false)).toBe(WINDOW_POLL_MS);
		expect(pollDelay(EMPTY_POST_MATCH, false)).toBe(IDLE_POLL_MS);
		expect(pollDelay(EMPTY_POST_MATCH, true)).toBe(HIDDEN_POLL_MS);
		expect(pollDelay(null, false)).toBe(IDLE_POLL_MS);
	});

	test("asks as often as after a run while auto-queue is on", () => {
		const on = { ...EMPTY_POST_MATCH, autoQueue: true };
		expect(pollDelay(on, false)).toBe(WINDOW_POLL_MS);
		expect(pollDelay(on, true)).toBe(WINDOW_POLL_MS * 2);
	});

	test("a refusal goes once the plate goes on to another state or run", () => {
		const open = { ...AFTER_RUN, rematch: LOBBY };
		const ready = { ...open, rematch: { ...LOBBY, ready: 2 } };
		expect(movedOn(open, ready)).toBe(false);
		const formed: PostMatchRematch = { ...LOBBY, state: "formed" };
		expect(movedOn(open, { ...open, rematch: formed })).toBe(true);
		const next = { ...open, run: { ...RUN, runId: "run-2" } };
		expect(movedOn(open, next)).toBe(true);
		expect(movedOn(null, open)).toBe(true);
	});

	test("the card shows while it matters and stays closed for its run", () => {
		expect(cardShows("countdown", AFTER_RUN, "run-1")).toBe(true);
		expect(cardShows("again", AFTER_RUN, null)).toBe(true);
		expect(cardShows("again", AFTER_RUN, "run-1")).toBe(false);
		expect(cardShows("queued", AFTER_RUN, null)).toBe(false);
		expect(cardShows("unlinked", AFTER_RUN, null)).toBe(false);
		expect(cardShows("off", AFTER_RUN, null)).toBe(false);
	});
});
