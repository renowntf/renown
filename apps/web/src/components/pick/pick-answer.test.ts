import { describe, expect, test } from "bun:test";
import { gauntletPickOffer } from "@renown/game-data";

import {
	afterAnswer,
	emptyTitle,
	PICK_DOWN,
	type PickLoad,
	readPickAnswer,
} from "./pick-answer";

// An outage in the middle of a pick never takes the pick off the screen. Only
// the API's 404 says that no pick is open. Example data only.

const PICK = {
	build: [],
	chosen: null,
	expiresAt: "2026-12-02T12:00:40.000Z",
	mission: "Gauntlet · Decoy",
	offers: ["quick_hands", "rapid_fire", "phoenix"].map((id) =>
		gauntletPickOffer(id, 0)
	),
	pickId: "example-pick",
	round: 2,
	squad: [],
	wave: 2,
};

const answered = (status: number, body: unknown = { error: "Example" }) =>
	readPickAnswer(Response.json(body, { status }));

async function openPick(): Promise<PickLoad> {
	const load = await answered(200, PICK);
	expect(load).toMatchObject({ kind: "open", pick: { pickId: PICK.pickId } });
	return load;
}

describe("an answer while a pick is open", () => {
	test("an error of the API keeps the pick on screen", async () => {
		const open = await openPick();
		for (const status of [429, 500, 502, 503]) {
			expect(afterAnswer(open, await answered(status))).toBe(open);
		}
		// No connection, and an answer cut off halfway.
		expect(afterAnswer(open, PICK_DOWN)).toBe(open);
		const cut = await readPickAnswer(new Response('{"build":['));
		expect(afterAnswer(open, cut)).toBe(open);
	});

	test("a 404 ends it, and so does a sign-out", async () => {
		const open = await openPick();
		for (const status of [401, 404]) {
			const next = afterAnswer(open, await answered(status));
			expect(next.kind).toBe("none");
			expect(emptyTitle(next)).toBe("Nothing to pick");
		}
	});
});

describe("an answer with no pick on screen", () => {
	test("an error never reads as nothing to pick", async () => {
		const next = afterAnswer({ kind: "loading" }, await answered(503));
		expect(next.kind).toBe("down");
		expect(emptyTitle(next)).not.toBe("Nothing to pick");
	});

	test("the pick comes up once the API answers again", async () => {
		expect(afterAnswer(PICK_DOWN, await answered(200, PICK)).kind).toBe("open");
	});
});
