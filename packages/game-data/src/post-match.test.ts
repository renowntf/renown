import { describe, expect, test } from "bun:test";

import {
	EMPTY_POST_MATCH,
	type PostMatchState,
	parsePostMatchState,
	rematchReadyLabel,
} from "./post-match";

// Example data only: made-up mercs and runs.

const ANSWER: PostMatchState = {
	autoQueue: true,
	generatedAt: "2026-12-08T12:00:05.000Z",
	queueAgain: {
		available: false,
		playlistId: "missions",
		reason: "The countdown queues you",
	},
	queued: false,
	rematch: {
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
				displayName: "Example Medic",
				image: "https://example.com/medic.png",
				leader: true,
				left: false,
				ready: true,
				stayed: true,
				steamId: "76561198000000012",
				you: false,
			},
		],
		outcome: null,
		playlistId: "missions",
		ready: 2,
		state: "open",
		total: 2,
	},
	requeue: {
		canCancel: true,
		dueAt: "2026-12-08T12:00:10.000Z",
		message: null,
		party: null,
		playlistId: "missions",
		state: "pending",
	},
	run: {
		endedAt: "2026-12-08T12:00:00.000Z",
		playlistId: "missions",
		runId: "run-1",
	},
	serversOpen: true,
};

describe("post-match answers", () => {
	test("a whole answer reads back as it was sent", () => {
		expect(parsePostMatchState(JSON.parse(JSON.stringify(ANSWER)))).toEqual(
			ANSWER
		);
		expect(parsePostMatchState(EMPTY_POST_MATCH)).toEqual(EMPTY_POST_MATCH);
	});

	test("anything that is not an answer is null", () => {
		expect(parsePostMatchState(null)).toBeNull();
		expect(parsePostMatchState([])).toBeNull();
		expect(
			parsePostMatchState({ error: "Authentication required" })
		).toBeNull();
	});

	test("a part of the wrong shape drops that part only", () => {
		const parsed = parsePostMatchState({
			...ANSWER,
			rematch: { ...ANSWER.rematch, state: "maybe" },
			requeue: { ...ANSWER.requeue, dueAt: "soon" },
			run: { ...ANSWER.run, playlistId: "not-a-playlist" },
		});
		expect(parsed?.rematch).toBeNull();
		expect(parsed?.requeue).toBeNull();
		expect(parsed?.run).toBeNull();
		expect(parsed?.autoQueue).toBe(true);
	});

	test("a member without a Steam ID is left out; missing flags are false", () => {
		const parsed = parsePostMatchState({
			...ANSWER,
			rematch: {
				...ANSWER.rematch,
				members: [{ displayName: "No id" }, { steamId: "76561198000000013" }],
			},
		});
		expect(parsed?.rematch?.members).toEqual([
			{
				displayName: "A merc",
				image: null,
				leader: false,
				left: false,
				ready: false,
				stayed: false,
				steamId: "76561198000000013",
				you: false,
			},
		]);
	});

	test("an older API without serversOpen counts the servers as open", () => {
		const { serversOpen: _gone, ...older } = ANSWER;
		expect(parsePostMatchState(older)?.serversOpen).toBe(true);
		expect(
			parsePostMatchState({ ...ANSWER, serversOpen: false })?.serversOpen
		).toBe(false);
	});

	test("ready x/y reads as the lobby shows it", () => {
		expect(rematchReadyLabel({ ready: 2, total: 4 })).toBe("Ready 2/4");
	});
});
