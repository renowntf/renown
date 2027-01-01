import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { getPortalSnapshot, type PortalSnapshot } from "@renown/game-data";

import { LAST_PLAYER_KEY } from "../lib/merc-mark";
import {
	flushPortal,
	flushPortalOnHide,
	forgetPlayer,
	loadLastPlayerPortal,
	loadSavedPortal,
	type SavedPlayer,
	type SavedPortal,
	savePortalLater,
} from "./offline";

// The copy of the portal on this device: one write for a load (#322), none
// for the server list, and never lost as the page is left nor written back
// after a sign-out. Made-up mercs only.

const realDocument = globalThis.document;
const realWindow = globalThis.window;
const PORTAL = getPortalSnapshot(new Date("2027-01-10T12:00:00.000Z"));
const SERVERS = [{ id: "teufort-01" }] as unknown as PortalSnapshot["activity"];

let tab: EventTarget & { visibilityState: string };
let store: Map<string, string>;
/** The portals written, in order. */
let writes: SavedPortal[];
let timers: Map<number, () => void>;
let idles: Map<number, () => void>;
let mercs = 0;

/** Runs what waits in there, as the browser would. */
function runAll(waiting: Map<number, () => void>): void {
	const runs = [...waiting.values()];
	waiting.clear();
	for (const run of runs) {
		run();
	}
}

/** Things settled, and then an idle moment came. */
function quietMoment(): void {
	runAll(timers);
	runAll(idles);
}

/** A merc no other test has: the module remembers the last copy. */
function newMerc(): SavedPlayer {
	mercs += 1;
	return { id: `merc-${mercs}`, image: null, name: `Example Merc ${mercs}` };
}

/** An answer of the API: new objects with the same things in them. */
function answer(displayName = "Example Merc"): PortalSnapshot {
	return { ...PORTAL, profile: { ...PORTAL.profile, displayName } };
}

beforeEach(() => {
	store = new Map();
	writes = [];
	timers = new Map();
	idles = new Map();
	let ids = 0;
	const wait = (waiting: Map<number, () => void>) => (run: () => void) => {
		ids += 1;
		waiting.set(ids, run);
		return ids;
	};
	tab = Object.assign(new EventTarget(), { visibilityState: "visible" });
	globalThis.document = tab as unknown as typeof document;
	globalThis.window = Object.assign(new EventTarget(), {
		cancelIdleCallback: (id: number) => idles.delete(id),
		clearTimeout: (id: number) => timers.delete(id),
		localStorage: {
			getItem: (key: string) => store.get(key) ?? null,
			removeItem: (key: string) => store.delete(key),
			setItem: (key: string, value: string) => {
				store.set(key, value);
				if (key !== LAST_PLAYER_KEY) {
					writes.push(JSON.parse(value) as SavedPortal);
				}
			},
		},
		requestIdleCallback: wait(idles),
		setTimeout: wait(timers),
	}) as unknown as typeof window;
});

afterEach(() => {
	flushPortal();
	globalThis.document = realDocument;
	globalThis.window = realWindow;
});

describe("saving the portal", () => {
	test("writes once for a load, in an idle moment, what came last", () => {
		const merc = newMerc();
		savePortalLater(merc, answer("first"));
		savePortalLater(merc, answer("second"));
		runAll(timers);
		savePortalLater(merc, answer("third"));
		expect(writes).toEqual([]);
		runAll(idles);
		expect(writes.map((saved) => saved.snapshot.profile.displayName)).toEqual([
			"third",
		]);
		quietMoment();
		expect(writes).toHaveLength(1);
		expect(loadLastPlayerPortal()?.player).toEqual(merc);
	});

	test("writes without an idle callback too (Safari)", () => {
		Reflect.deleteProperty(window, "requestIdleCallback");
		savePortalLater(newMerc(), answer());
		runAll(timers);
		expect(writes).toHaveLength(1);
	});

	test("keeps an empty server list in the copy, which still loads", () => {
		const merc = newMerc();
		savePortalLater(merc, { ...answer(), activity: SERVERS });
		quietMoment();
		expect(writes[0]?.snapshot.activity).toEqual([]);
		expect(loadSavedPortal(merc.id)?.snapshot.activity).toEqual([]);
	});

	test("writes nothing when only the server list changed", () => {
		const merc = newMerc();
		const snapshot = answer();
		savePortalLater(merc, snapshot);
		quietMoment();
		savePortalLater({ ...merc }, { ...snapshot, activity: SERVERS });
		quietMoment();
		expect(writes).toHaveLength(1);
		// The next answer of the API is saved again.
		savePortalLater(merc, answer());
		quietMoment();
		expect(writes).toHaveLength(2);
	});

	test("writes one merc's copy before another's waits", () => {
		const [one, two] = [newMerc(), newMerc()];
		savePortalLater(one, answer());
		savePortalLater(two, answer());
		expect(writes.map((saved) => saved.player?.id)).toEqual([one.id]);
		quietMoment();
		expect(writes.map((saved) => saved.player?.id)).toEqual([one.id, two.id]);
	});
});

describe("a save that waits as the page goes", () => {
	test("is written on pagehide, once", () => {
		const stop = flushPortalOnHide();
		savePortalLater(newMerc(), answer());
		window.dispatchEvent(new Event("pagehide"));
		expect(writes).toHaveLength(1);
		quietMoment();
		stop();
		expect(writes).toHaveLength(1);
	});

	test("is written as the tab is hidden, and at once in a hidden tab", () => {
		const stop = flushPortalOnHide();
		const merc = newMerc();
		savePortalLater(merc, answer());
		tab.dispatchEvent(new Event("visibilitychange"));
		expect(writes).toHaveLength(0);
		tab.visibilityState = "hidden";
		tab.dispatchEvent(new Event("visibilitychange"));
		expect(writes).toHaveLength(1);
		savePortalLater(merc, answer());
		expect(writes).toHaveLength(2);
		stop();
	});

	test("is written as the portal is left for another page", () => {
		const stop = flushPortalOnHide();
		savePortalLater(newMerc(), answer());
		stop();
		expect(writes).toHaveLength(1);
	});
});

describe("a sign-out", () => {
	test("calls off the save that waits: nothing comes back", () => {
		const stop = flushPortalOnHide();
		const merc = newMerc();
		savePortalLater(merc, answer());
		runAll(timers);
		forgetPlayer(merc.id);
		quietMoment();
		window.dispatchEvent(new Event("pagehide"));
		stop();
		expect(writes).toEqual([]);
		expect(loadSavedPortal(merc.id)).toBeNull();
		expect(store.has(LAST_PLAYER_KEY)).toBe(false);
	});

	test("leaves another merc's save alone", () => {
		const merc = newMerc();
		savePortalLater(merc, answer());
		forgetPlayer(newMerc().id);
		quietMoment();
		expect(writes.map((saved) => saved.player?.id)).toEqual([merc.id]);
	});
});
