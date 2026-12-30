import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import {
	newPlayerMission,
	type OwnPlayerMission,
	type PlayerMission,
} from "@renown/game-data";

import {
	draftKeeper,
	hasMaskedWord,
	isSent,
	openDraft,
	parseDraft,
} from "./mission-draft";

// What a tab keeps of a mission until it is saved, and what the editor opens
// with the next time.

const ID = "abcdefghij12";
const before = Object.getOwnPropertyDescriptor(globalThis, "window");
const storage = new Map<string, string>();
const called = (title: string): PlayerMission => ({
	...newPlayerMission(),
	title,
});
const own = (title: string, revision: number): OwnPlayerMission => ({
	id: ID,
	mission: called(title),
	revision,
	shared: null,
	takenDown: null,
	updatedAt: "2026-12-01T12:00:00.000Z",
});
const draft = (title: string, revision: number, ...sent: string[]) => ({
	mission: called(title),
	revision,
	sent: sent.map(called),
});

beforeAll(() => {
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: {
			sessionStorage: {
				getItem: (key: string) => storage.get(key) ?? null,
				removeItem: (key: string) => storage.delete(key),
				setItem: (key: string, value: string) => storage.set(key, value),
			},
		},
	});
});

beforeEach(() => storage.clear());

afterAll(() => {
	if (before) {
		Object.defineProperty(globalThis, "window", before);
	} else {
		Reflect.deleteProperty(globalThis, "window");
	}
});

test("a refresh during a save opens with the newer change", () => {
	const kept = draft("Newer", 1, "On its way");
	// The save on its way did not get there yet, or it did.
	for (const stored of [own("Mine", 1), own("On its way", 2)]) {
		expect(openDraft(kept, stored)).toEqual({
			mission: called("Newer"),
			revision: stored.revision,
			sent: [called("On its way"), called("Newer")],
		});
	}
	expect(openDraft(kept, own("Newer", 3))).toBe("stored");
});

test("a new mission nothing was saved of comes back too", () => {
	expect(openDraft(draft("Newer", 0), null)).toMatchObject({
		mission: called("Newer"),
		revision: 0,
	});
	expect(openDraft(null, null)).toBe("stored");
});

test("a draft never goes over a newer save, or a deleted mission", () => {
	expect(openDraft(draft("Newer", 1), own("Other tab", 2))).toBe("changed");
	expect(openDraft(draft("Newer", 1), null)).toBe("changed");
});

test("the draft is one account's, and gone when it is saved", () => {
	const mine = draftKeeper(ID, "one");
	mine.keep(draft("Newer", 1, "On its way"));
	expect(mine.kept()).toBe(true);
	expect(draftKeeper(ID, "one").read()).toEqual(
		draft("Newer", 1, "On its way")
	);
	expect(draftKeeper(ID, "two").read()).toBeNull();
	expect(draftKeeper(ID, null).read()).toBeNull();
	mine.keep(null);
	expect(mine.kept()).toBe(false);
	expect(storage.size).toBe(0);
});

test("an editor that is closing leaves the next one's draft alone", () => {
	const closing = draftKeeper(ID, "one");
	closing.keep(draft("Old", 1));
	const next = draftKeeper(ID, "one");
	next.read();
	next.keep(draft("New", 1));
	closing.keep(draft("Old", 2));
	closing.keep(null);
	expect(draftKeeper(ID, "one").read()).toEqual(draft("New", 1));
});

test("anything else in the storage is no draft", () => {
	for (const text of ["", "{", "null", "[]", '{"mission":{},"sent":[]}']) {
		expect(parseDraft(text)).toBeNull();
	}
});

test("blocked words are masked in the copy of the API, nothing else differs", () => {
	const typed = called(" My badword  mission ");
	const stored = called("My ******* mission");
	expect(isSent(stored, typed)).toBe(true);
	expect(isSent(called("My badword mission"), typed)).toBe(true);
	expect(isSent(called("My ******* missioN"), typed)).toBe(false);
	expect(isSent({ ...stored, startingCurrency: 1 }, typed)).toBe(false);
	expect(hasMaskedWord("title", typed, stored)).toBe(true);
	expect(hasMaskedWord("description", typed, stored)).toBe(false);
	expect(hasMaskedWord("title", stored, stored)).toBe(false);
	expect(hasMaskedWord("title", called("My badword mis"), stored)).toBe(false);
	expect(hasMaskedWord("title", typed, undefined)).toBe(false);
});
