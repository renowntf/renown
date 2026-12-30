import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import {
	newPlayerMission,
	type OwnPlayerMission,
	PLAYER_MISSION_LIMITS,
	type PlayerMission,
	readPlayerMission,
} from "@renown/game-data";

import {
	missionSaver,
	RETRY_PAUSE_MS,
	SAVE_PAUSE_MS,
	type SaveAnswer,
	type SaveState,
} from "./mission-saver";

// Saving while a mission is made: the newest version always gets there, a
// save whose answer got lost is not taken for someone else's, and a newer
// version from another tab is never written over.

/** What becomes of a save: it gets there, it does not, or it does and the
 * answer gets lost on the way back. */
type Fate = "ok" | "away" | "lost";

const MISSION = newPlayerMission();
const called = (title: string): PlayerMission => ({ ...MISSION, title });

function own(mission: PlayerMission, revision: number): OwnPlayerMission {
	return {
		id: "abcdefghij12",
		mission,
		revision,
		shared: null,
		takenDown: null,
		updatedAt: "2026-12-01T12:00:00.000Z",
	};
}

/** An editor on an API that keeps one mission, as the real one does: a save
 * names the revision it changes, and only the newest one may be changed. */
function workshop(stored: OwnPlayerMission | null = null) {
	const api = {
		fates: [] as Fate[],
		readable: true,
		sent: [] as string[],
		stored,
	};
	const states: SaveState[] = [];
	const answer = (mission: PlayerMission, revision: number): SaveAnswer => {
		api.sent.push(mission.title);
		const fate = api.fates.shift() ?? "ok";
		if (fate === "away") {
			return { kind: "later", message: "Offline." };
		}
		if ((api.stored?.revision ?? 0) !== revision) {
			return { kind: "changed", message: "Changed somewhere else." };
		}
		const read = readPlayerMission(mission);
		if ("problem" in read) {
			return { kind: "refused", message: read.problem, over: false };
		}
		api.stored = own(read.value, revision + 1);
		return fate === "lost"
			? { kind: "later", message: "Offline." }
			: { kind: "saved", own: api.stored };
	};
	const saver = missionSaver({
		mission: stored?.mission ?? MISSION,
		onSaved: () => undefined,
		onState: (state) => states.push(state),
		read: () => Promise.resolve(api.readable ? api.stored : null),
		revision: stored?.revision ?? 0,
		send: (mission, revision) => Promise.resolve(answer(mission, revision)),
	});
	return { api, saver, state: () => states.at(-1) };
}

/** Lets the answers that are there arrive. */
async function settle() {
	for (let turn = 0; turn < 30; turn += 1) {
		await Promise.resolve();
	}
}

async function wait(ms: number) {
	jest.advanceTimersByTime(ms);
	await settle();
}

beforeEach(() => {
	jest.useFakeTimers();
});

afterEach(() => {
	jest.useRealTimers();
});

describe("saving a mission while it is made", () => {
	test("a pause after the last change saves the newest version, once", async () => {
		const { api, saver, state } = workshop();
		saver.edit(called("Two"));
		await wait(SAVE_PAUSE_MS - 1);
		saver.edit(called("Two Cities"));
		await wait(SAVE_PAUSE_MS - 1);
		expect(api.sent).toEqual([]);
		expect(state()).toEqual({ kind: "waiting" });
		await wait(1);
		expect(api.sent).toEqual(["Two Cities"]);
		expect(state()).toEqual({ kind: "saved" });
		expect(saver.revision()).toBe(1);
		await wait(RETRY_PAUSE_MS * 3);
		expect(api.sent).toHaveLength(1);
	});

	test("a change made during a save is saved after it", async () => {
		const { api, saver, state } = workshop();
		saver.edit(called("First"));
		jest.advanceTimersByTime(SAVE_PAUSE_MS);
		saver.edit(called("Second"));
		await settle();
		expect(api.sent).toEqual(["First"]);
		expect(state()).toEqual({ kind: "waiting" });
		await wait(SAVE_PAUSE_MS);
		expect(api.sent).toEqual(["First", "Second"]);
		expect(state()).toEqual({ kind: "saved" });
	});

	test("undone back to the saved version, there is nothing to save", async () => {
		const { api, saver, state } = workshop();
		saver.edit(called("Oops"));
		saver.edit(MISSION);
		expect(state()).toEqual({ kind: "idle" });
		await wait(SAVE_PAUSE_MS);
		expect(api.sent).toEqual([]);
	});

	test("a version the API refuses is not sent again, the next one is", async () => {
		const { api, saver, state } = workshop();
		saver.edit(called("x".repeat(PLAYER_MISSION_LIMITS.title + 1)));
		await wait(SAVE_PAUSE_MS);
		expect(state()).toMatchObject({ kind: "refused", over: false });
		await wait(RETRY_PAUSE_MS * 3);
		expect(api.sent).toHaveLength(1);
		saver.edit(called("Shorter"));
		await wait(SAVE_PAUSE_MS);
		expect(state()).toEqual({ kind: "saved" });
		expect(api.stored?.mission.title).toBe("Shorter");
	});
});

describe("a save that does not get through", () => {
	test("is sent again by itself", async () => {
		const { api, saver, state } = workshop();
		api.fates = ["away"];
		saver.edit(called("Two Cities"));
		await wait(SAVE_PAUSE_MS);
		expect(state()).toEqual({ kind: "retrying", message: "Offline." });
		expect(api.stored).toBeNull();
		await wait(RETRY_PAUSE_MS);
		expect(state()).toEqual({ kind: "saved" });
		expect(api.stored?.mission.title).toBe("Two Cities");
	});

	test("with only its answer lost, the editor goes on from it", async () => {
		const { api, saver, state } = workshop();
		api.fates = ["lost"];
		// The API trims the name; it is still the version that was sent.
		saver.edit(called("  Two   Cities "));
		await wait(SAVE_PAUSE_MS);
		expect(state()).toMatchObject({ kind: "retrying" });
		await wait(RETRY_PAUSE_MS);
		expect(state()).toEqual({ kind: "saved" });
		expect(api.stored?.mission.title).toBe("Two Cities");
		expect(saver.revision()).toBe(api.stored?.revision as number);
	});

	test("an older one that did get there does not stop the newest", async () => {
		const { api, saver, state } = workshop();
		api.fates = ["lost", "away"];
		saver.edit(called("First"));
		await wait(SAVE_PAUSE_MS);
		saver.edit(called("Second"));
		await wait(SAVE_PAUSE_MS);
		expect(api.stored?.mission.title).toBe("First");
		await wait(RETRY_PAUSE_MS);
		expect(state()).toEqual({ kind: "saved" });
		expect(api.stored?.mission.title).toBe("Second");
	});

	test("undone after it, the API still gets what is on the screen", async () => {
		const { api, saver, state } = workshop(own(called("Kept"), 1));
		const kept = api.stored?.mission as PlayerMission;
		api.fates = ["lost"];
		saver.edit(called("Oops"));
		await wait(SAVE_PAUSE_MS);
		saver.edit(kept);
		await wait(SAVE_PAUSE_MS);
		expect(state()).toEqual({ kind: "saved" });
		expect(api.stored?.mission.title).toBe("Kept");
	});

	test("waits while the API cannot say what it has", async () => {
		const { api, saver, state } = workshop();
		api.fates = ["lost"];
		api.readable = false;
		saver.edit(called("Two Cities"));
		await wait(SAVE_PAUSE_MS);
		await wait(RETRY_PAUSE_MS);
		expect(state()).toMatchObject({ kind: "retrying" });
		api.readable = true;
		await wait(RETRY_PAUSE_MS);
		expect(state()).toEqual({ kind: "saved" });
	});
});

describe("a newer version from another tab", () => {
	test("is never written over", async () => {
		const { api, saver, state } = workshop(own(called("Mine"), 1));
		api.stored = own(called("Other tab"), 2);
		saver.edit(called("Old tab"));
		await wait(SAVE_PAUSE_MS);
		expect(state()).toEqual({
			kind: "refused",
			message: "Changed somewhere else.",
			over: true,
		});
		saver.edit(called("Old tab again"));
		await wait(RETRY_PAUSE_MS * 3);
		expect(await saver.flush()).toBe(false);
		expect(api.sent).toEqual(["Old tab"]);
		expect(api.stored.mission.title).toBe("Other tab");
	});

	test("nor is it after a save that got lost", async () => {
		const { api, saver, state } = workshop(own(called("Mine"), 1));
		api.fates = ["away"];
		saver.edit(called("Old tab"));
		await wait(SAVE_PAUSE_MS);
		api.stored = own(called("Other tab"), 2);
		await wait(RETRY_PAUSE_MS);
		expect(state()).toMatchObject({ kind: "refused", over: true });
		expect(api.stored.mission.title).toBe("Other tab");
	});
});

describe("saving now", () => {
	test("says whether everything on the screen is saved", async () => {
		const { api, saver } = workshop();
		expect(await saver.flush()).toBe(true);
		expect(api.sent).toEqual([]);
		saver.edit(called("Two Cities"));
		expect(await saver.flush()).toBe(true);
		expect(api.sent).toEqual(["Two Cities"]);
		api.fates = ["away"];
		saver.edit(called("Three Cities"));
		expect(await saver.flush()).toBe(false);
	});

	test("waits for an older save on its way, then sends the newest", async () => {
		const { api, saver } = workshop();
		saver.edit(called("First"));
		const first = saver.flush();
		saver.edit(called("Second"));
		expect(await saver.flush()).toBe(true);
		await first;
		expect(api.sent).toEqual(["First", "Second"]);
	});

	test("leaving the page sends the last change and stops there", async () => {
		const { api, saver } = workshop();
		api.fates = ["away"];
		saver.edit(called("Two Cities"));
		expect(await saver.stop()).toBe(false);
		expect(api.sent).toEqual(["Two Cities"]);
		await wait(RETRY_PAUSE_MS * 3);
		expect(api.sent).toHaveLength(1);
	});
});
