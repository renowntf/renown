import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";

import {
	type BuildWatch,
	CHECK_EVERY_MS,
	JUST_LOADED_MS,
	watchBuild,
} from "./build-watch";
import { memoryMarks } from "./test-marks";

// The build check with fake timers: a page of build "a", and a site that
// answers /version.json with `deployed`.

let clock: number;
let deployed: unknown;
let asked: number;
let reloads: number;
let state: {
	editing: boolean;
	held: boolean;
	unsaved: boolean;
};
let marks: ReturnType<typeof memoryMarks>;
let watching: BuildWatch | null;

/** Moves the clock and the timers on together. */
async function advance(ms: number) {
	clock += ms;
	jest.advanceTimersByTime(ms);
	// Lets the answer of /version.json arrive: a few turns of the promise queue.
	await Array.from({ length: 5 }).reduce<Promise<void>>(
		(turn) => turn.then(() => undefined),
		Promise.resolve()
	);
}

function start(): BuildWatch {
	watching = watchBuild({
		build: "a",
		deployed: () => {
			asked += 1;
			return deployed instanceof Error
				? Promise.reject(deployed)
				: Promise.resolve(deployed);
		},
		editing: () => state.editing,
		held: () => state.held,
		marks,
		now: () => clock,
		reload: () => {
			reloads += 1;
		},
		unsaved: () => state.unsaved,
	});
	return watching;
}

/** A page the player has been using for a while when build "b" ships. */
async function inUseWhenDeployed(): Promise<BuildWatch> {
	const watch = start();
	await advance(JUST_LOADED_MS);
	watch.input();
	deployed = { build: "b" };
	await watch.check();
	return watch;
}

beforeEach(() => {
	jest.useFakeTimers();
	clock = 1_000_000;
	deployed = { build: "a" };
	asked = 0;
	reloads = 0;
	state = { editing: false, held: false, unsaved: false };
	marks = memoryMarks();
	watching = null;
});

afterEach(() => {
	watching?.stop();
	jest.useRealTimers();
});

describe("asking which build is deployed", () => {
	test("once at the start, then every few minutes", async () => {
		start();
		await advance(0);
		expect(asked).toBe(1);
		await advance(CHECK_EVERY_MS);
		expect(asked).toBe(2);
		await advance(CHECK_EVERY_MS * 2);
		expect(asked).toBe(4);
		expect(CHECK_EVERY_MS).toBeLessThanOrEqual(5 * 60_000);
	});

	test("on focus and when the tab is shown (check)", async () => {
		const watch = start();
		await advance(0);
		await watch.check();
		await watch.check();
		expect(asked).toBe(3);
	});

	test("the same build, no answer or no network: nothing happens", async () => {
		const watch = start();
		await advance(CHECK_EVERY_MS * 3);
		deployed = null;
		await watch.check();
		deployed = new Error("offline");
		await watch.check();
		watch.navigated();
		await advance(CHECK_EVERY_MS);
		expect(reloads).toBe(0);
	});
});

describe("a new deploy", () => {
	test("a page just loaded, not touched yet, loads again at once", async () => {
		deployed = { build: "b" };
		start();
		await advance(0);
		expect(reloads).toBe(1);
		expect(marks.keys()).toEqual(["renown-reload:deploy:b"]);
	});

	test("a page the player touched does not, even just loaded", async () => {
		const watch = start();
		watch.input();
		deployed = { build: "b" };
		await watch.check();
		expect(reloads).toBe(0);
	});

	test("a tab left alone never loads again by itself", async () => {
		const watch = await inUseWhenDeployed();
		// Idle for hours, checked on every tick and focus: the page stays.
		await advance(CHECK_EVERY_MS * 40);
		await watch.check();
		expect(reloads).toBe(0);
	});

	test("a tab behind the game (hidden, then shown) stays as it was", async () => {
		// Joining a server hands the screen to TF2: the tab is hidden, then
		// shown again when the player comes back. Neither reloads it.
		const watch = await inUseWhenDeployed();
		await advance(CHECK_EVERY_MS * 10);
		await watch.check();
		expect(reloads).toBe(0);
	});

	test("goes on the next change of screen, once", async () => {
		const watch = await inUseWhenDeployed();
		expect(reloads).toBe(0);
		watch.navigated();
		expect(reloads).toBe(1);
		watch.navigated();
		expect(reloads).toBe(1);
	});

	test("never while typing, with typing not sent, or in the queue", async () => {
		const watch = await inUseWhenDeployed();
		for (const busy of ["editing", "unsaved", "held"] as const) {
			state = { ...state, [busy]: true };
		}
		watch.navigated();
		await advance(CHECK_EVERY_MS * 10);
		expect(reloads).toBe(0);
		state.editing = false;
		watch.navigated();
		expect(reloads).toBe(0);
		state.unsaved = false;
		watch.navigated();
		expect(reloads).toBe(0);
		// Out of the queue: still nothing until the player changes screen.
		state.held = false;
		await advance(CHECK_EVERY_MS);
		expect(reloads).toBe(0);
		watch.navigated();
		expect(reloads).toBe(1);
	});

	test("once per build: a page that comes back on the old build stays", async () => {
		deployed = { build: "b" };
		start();
		await advance(0);
		expect(reloads).toBe(1);
		watching?.stop();
		// The reload got the old page again (a proxy still on the old build).
		const again = start();
		await advance(0);
		await again.check();
		again.navigated();
		expect(reloads).toBe(1);
		// A later deploy gets its own reload, on the next change of screen.
		again.input();
		deployed = { build: "c" };
		await again.check();
		expect(reloads).toBe(1);
		again.navigated();
		expect(reloads).toBe(2);
	});
});
