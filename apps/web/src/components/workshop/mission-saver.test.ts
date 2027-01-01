import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import {
	newPlayerMission,
	type OwnPlayerMission,
	PLAYER_MISSION_LIMITS,
	type PlayerMission,
	readPlayerMission,
} from "@renown/game-data";

import type { MissionDraft } from "./mission-draft";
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
function workshop(
	stored: OwnPlayerMission | null = null,
	sentBefore: PlayerMission[] = []
) {
	const kept: (MissionDraft | null)[] = [];
	const moved: string[] = [];
	const api = {
		fates: [] as Fate[],
		/** The mission's id is another account's. */
		foreign: false,
		/** Answers wait for this. */
		gate: null as Promise<void> | null,
		readable: true,
		sent: [] as string[],
		stored,
	};
	const states: SaveState[] = [];
	const told: OwnPlayerMission[] = [];
	const answer = (mission: PlayerMission, revision: number): SaveAnswer => {
		api.sent.push(mission.title);
		const fate = api.fates.shift() ?? "ok";
		if (fate === "away") {
			return { kind: "later", message: "Offline." };
		}
		if (api.foreign) {
			return { kind: "taken", message: "There is no such mission" };
		}
		if ((api.stored?.revision ?? 0) !== revision) {
			return { kind: "changed", message: "Changed somewhere else." };
		}
		const read = readPlayerMission(mission);
		if ("problem" in read) {
			return { kind: "refused", message: read.problem, over: false };
		}
		const title = read.value.title.replace("badword", "*******");
		api.stored = own({ ...read.value, title }, revision + 1);
		return fate === "lost"
			? { kind: "later", message: "Offline." }
			: { kind: "saved", own: api.stored };
	};
	const saver = missionSaver({
		mission: stored?.mission ?? MISSION,
		onKeep: (draft) => kept.push(draft),
		onSaved: (now) => told.push(now),
		onState: (state) => states.push(state),
		onTaken: (made) => moved.push(made.title),
		read: () => Promise.resolve(api.readable ? api.stored : null),
		revision: stored?.revision ?? 0,
		send: async (mission, revision) => {
			if (api.gate) {
				await api.gate;
			}
			return answer(mission, revision);
		},
		sent: sentBefore,
	});
	return {
		api,
		kept: () => kept.at(-1),
		moved,
		saver,
		state: () => states.at(-1),
		told: () => told.at(-1),
	};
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

	test("with a blocked word masked in it, is not taken for another tab's", async () => {
		const { api, saver, state } = workshop();
		api.fates = ["lost"];
		saver.edit(called("My badword mission"));
		await wait(SAVE_PAUSE_MS);
		expect(api.stored?.mission.title).toBe("My ******* mission");
		await wait(RETRY_PAUSE_MS);
		expect(state()).toEqual({ kind: "saved" });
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

describe("what the tab keeps until it is saved", () => {
	test("each change, until all of them are saved", async () => {
		const { api, kept, saver } = workshop();
		const slow = Promise.withResolvers<void>();
		api.gate = slow.promise;
		saver.edit(called("First"));
		expect(kept()).toEqual({ mission: called("First"), revision: 0, sent: [] });
		jest.advanceTimersByTime(SAVE_PAUSE_MS);
		saver.edit(called("Second"));
		// A refresh here: the API may have the first by then, or not.
		expect(kept()).toEqual({
			mission: called("Second"),
			revision: 0,
			sent: [called("First")],
		});
		slow.resolve();
		await settle();
		expect(kept()).toMatchObject({ mission: called("Second"), revision: 1 });
		await wait(SAVE_PAUSE_MS);
		expect(kept()).toBeNull();
	});

	test("a closed editor that could not save leaves its work there", async () => {
		const { api, kept, saver } = workshop(own(called("Mine"), 3));
		api.fates = ["away"];
		saver.edit(called("Newer"));
		expect(await saver.stop()).toBe(false);
		expect(kept()).toMatchObject({ mission: called("Newer"), revision: 3 });
	});

	test("the next editor goes on from it, whichever save got there", async () => {
		const { api, saver, state } = workshop(own(called("Mine"), 3), [
			called("On its way"),
		]);
		saver.edit(called("Newer"));
		// The save of the page before the refresh arrives only now.
		api.stored = own(called("On its way"), 4);
		await wait(SAVE_PAUSE_MS);
		expect(state()).toEqual({ kind: "saved" });
		expect(api.stored.mission.title).toBe("Newer");
	});

	test("closing asks first when the last change cannot be sent", async () => {
		const { api, saver } = workshop();
		expect(saver.atRisk()).toBe(false);
		const slow = Promise.withResolvers<void>();
		api.gate = slow.promise;
		saver.edit(called("First"));
		// Sent as the page goes away.
		expect(saver.atRisk()).toBe(false);
		jest.advanceTimersByTime(SAVE_PAUSE_MS);
		expect(saver.atRisk()).toBe(false);
		saver.edit(called("Second"));
		expect(saver.atRisk()).toBe(true);
		slow.resolve();
		await settle();
		api.fates = ["away"];
		await wait(SAVE_PAUSE_MS);
		expect(saver.atRisk()).toBe(true);
		await wait(RETRY_PAUSE_MS);
		expect(saver.atRisk()).toBe(false);
	});
});

test("a new mission on somebody else's address moves, with every change", async () => {
	const { api, kept, moved, saver } = workshop();
	api.foreign = true;
	saver.edit(called("Mine"));
	await wait(SAVE_PAUSE_MS);
	saver.edit(called("Mine too"));
	expect(moved).toEqual(["Mine", "Mine too"]);
	expect(kept()).toBeNull();
	await wait(RETRY_PAUSE_MS * 3);
	expect(api.sent).toHaveLength(1);
});

describe("back in a tab that was left open", () => {
	test("it goes on from the newer save of the other tab", async () => {
		const { api, saver, state } = workshop(own(called("Mine"), 1));
		api.stored = own(called("Other tab"), 2);
		expect(saver.adopt(api.stored)).toBe(true);
		saver.edit(called("Old tab"));
		await wait(SAVE_PAUSE_MS);
		expect(state()).toEqual({ kind: "saved" });
		expect(api.stored.mission.title).toBe("Old tab");
	});

	test("but never over work of its own, nor from an older save", async () => {
		const { saver } = workshop(own(called("Mine"), 2));
		expect(saver.adopt(own(called("Older"), 1))).toBe(false);
		saver.edit(called("Typed here"));
		expect(saver.adopt(own(called("Other tab"), 3))).toBe(false);
	});

	test("with both windows open, a download first asks for the newest", async () => {
		const { api, saver } = workshop(own(called("Mine"), 1));
		expect(await saver.catchUp()).toBe("newest");
		api.stored = own(called("Other tab"), 2);
		expect(await saver.catchUp()).toEqual(api.stored);
		expect(saver.revision()).toBe(2);
		saver.edit(called("Typed here"));
		expect(await saver.catchUp()).toBe("newest");
		expect(api.sent).toEqual(["Typed here"]);
		api.fates = ["away"];
		saver.edit(called("Offline"));
		expect(await saver.catchUp()).toBe("unsaved");
	});

	test("a page staff took down shows here, though the mission is the same", async () => {
		const { api, saver, told } = workshop(own(called("Mine"), 1));
		const at = "2026-12-02T12:00:00.000Z";
		const takenDown = { at, reason: "Example reason" };
		api.stored = { ...own(called("Mine"), 1), takenDown };
		expect(await saver.catchUp()).toBe("newest");
		expect(told()?.takenDown).toEqual(takenDown);
		expect(saver.revision()).toBe(1);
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
