import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	spyOn,
	test,
} from "bun:test";
import { EVENT_READY } from "@renown/game-data";

import type * as StreamModule from "./chat/event-stream";
import type * as WatchModule from "./use-watch";

// #472: a game server that crashed says no change, so the list of live
// matches is asked for on a timer too while the page is in view.

let stream: typeof StreamModule;
let watch: typeof WatchModule;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	stream = await import("./chat/event-stream");
	watch = await import("./use-watch");
}, 30_000);

const page = globalThis as unknown as Record<string, unknown>;
const before = ["document", "EventSource", "fetch", "window"].map(
	(name) => [name, Object.getOwnPropertyDescriptor(page, name)] as const
);

class FakePage extends EventTarget {
	visibilityState = "visible";
	turn(state: "hidden" | "visible") {
		this.visibilityState = state;
		this.dispatchEvent(new Event("visibilitychange"));
	}
}

let tab: FakePage;
let timers: Map<number, { ms: number; run: () => void }>;

/** Fires the one timer that waits, and says how long it waited. */
function fire(): number {
	expect(timers.size).toBe(1);
	const [timer] = timers.values();
	if (!timer) {
		throw new Error("no timer waits");
	}
	timers.clear();
	timer.run();
	return timer.ms;
}

/** Keeps a list fresh and counts the asks. */
function start() {
	const state = { asked: 0, changed: () => undefined as void, followed: true };
	const stop = watch.keepListFresh(
		() => {
			state.asked += 1;
		},
		(changed) => {
			state.changed = changed;
			return () => {
				state.followed = false;
			};
		}
	);
	return { state, stop };
}

beforeEach(() => {
	tab = new FakePage();
	timers = new Map();
	let last = 0;
	const put = (name: string, value: unknown) =>
		Object.defineProperty(page, name, { configurable: true, value });
	put("document", tab);
	put("window", {
		clearTimeout: (id?: number) => timers.delete(id ?? 0),
		setTimeout: (run: () => void, ms: number) => {
			last += 1;
			timers.set(last, { ms, run });
			return last;
		},
	});
});

afterEach(() => {
	for (const [name, descriptor] of before) {
		if (descriptor) {
			Object.defineProperty(page, name, descriptor);
		} else {
			delete page[name];
		}
	}
});

describe("the list of live matches", () => {
	test("is asked for at once and every minute, with no change said", () => {
		const { state } = start();
		expect(state.asked).toBe(1);
		expect(fire()).toBe(watch.LIST_POLL_MS);
		expect(fire()).toBe(watch.LIST_POLL_MS);
		expect(state.asked).toBe(3);
		expect(watch.LIST_POLL_MS).toBe(60_000);
	});

	test("several changes at once ask once, soon, on the same timer", () => {
		const { state } = start();
		state.changed();
		state.changed();
		expect(state.asked).toBe(1);
		expect(fire()).toBeLessThanOrEqual(2000);
		expect(state.asked).toBe(2);
		expect(fire()).toBe(watch.LIST_POLL_MS);
	});

	test("rests while the page is hidden and asks at once when it is back", () => {
		const { state } = start();
		tab.turn("hidden");
		expect(timers.size).toBe(0);
		state.changed();
		fire();
		expect(state.asked).toBe(1);
		expect(timers.size).toBe(0);
		tab.turn("visible");
		expect(state.asked).toBe(2);
		expect(timers.size).toBe(1);
	});

	test("leaves no timer and no listener behind", () => {
		const { state, stop } = start();
		stop();
		expect(timers.size).toBe(0);
		expect(state.followed).toBe(false);
		tab.turn("visible");
		expect(state.asked).toBe(1);
	});
});

describe("a stream that opens late", () => {
	test("the list is asked for again, as a change before it was never said", async () => {
		const opened: FakeSource[] = [];
		class FakeSource {
			onmessage: ((message: { data: string }) => void) | null = null;
			constructor() {
				opened.push(this);
			}
			close() {
				this.onmessage = null;
			}
		}
		Object.defineProperty(page, "EventSource", {
			configurable: true,
			value: FakeSource,
		});
		stream.forgetStream();
		let asked = 0;
		const stop = watch.keepListFresh(() => {
			asked += 1;
		});
		await new Promise((done) => setImmediate(done));
		expect(asked).toBe(1);
		const ready = {
			at: "2026-12-12T14:00:00.000Z",
			data: { lastId: "1764590400000001" },
			id: "",
			topic: "stream",
			type: EVENT_READY,
		};
		opened[0]?.onmessage?.({ data: JSON.stringify(ready) });
		expect(fire()).toBeLessThanOrEqual(2000);
		expect(asked).toBe(2);
		stop();
		await new Promise((done) => setImmediate(done));
		stream.forgetStream();
	});
});

/** The answers on their way, in the order they were asked for. */
function slowNetwork() {
	const waiting: ((body: unknown) => Promise<void>)[] = [];
	Object.defineProperty(page, "fetch", {
		configurable: true,
		value: () =>
			new Promise<Response>((resolve) => {
				waiting.push(async (body) => {
					resolve(Response.json(body));
					// The reader of the answer takes its turns.
					await new Promise((done) => setImmediate(done));
				});
			}),
	});
	return async (turn: number, body: unknown) => {
		const arrive = waiting[turn];
		if (!arrive) {
			throw new Error(`ask ${turn} was never made`);
		}
		await arrive(body);
	};
}

describe("answers that come in the wrong order", () => {
	const at = "2026-12-12T14:00:00.000Z";
	const running = (serverId: string) => ({
		matches: [
			{ mapId: "mvm_decoy", serverId, startedAt: at, updatedAt: at, wave: 1 },
		],
		recent: [],
	});

	test("an old list never replaces a newer one", async () => {
		const arrive = slowNetwork();
		const shown: (string | undefined)[] = [];
		const ask = watch.watchListAsker(
			(list) => shown.push(list.matches[0]?.serverId),
			new AbortController().signal
		);
		void ask();
		void ask();
		void ask();
		await arrive(1, running("second"));
		await arrive(0, running("first"));
		await arrive(2, running("third"));
		expect(shown).toEqual(["second", "third"]);
	});

	test("an old answer never puts an ended match back", async () => {
		const arrive = slowNetwork();
		const shown: string[] = [];
		let changed: (serverId: string | null) => void = () => undefined;
		const stop = watch.followWatchMatch(
			"ab12",
			(watched) => shown.push(watched.state),
			(refresh) => {
				changed = refresh;
				return () => undefined;
			}
		);
		changed("ab12");
		await arrive(1, { match: null });
		await arrive(0, {
			match: {
				mapId: "mvm_decoy",
				players: [{ displayName: "Ana" }],
				startedAt: at,
				updatedAt: at,
			},
		});
		expect(shown).toEqual(["gone"]);
		expect(timers.size).toBe(1);
		stop();
		expect(timers.size).toBe(0);
	});
});

describe("an API that does not answer", () => {
	const answers = (...statuses: number[]) =>
		Object.defineProperty(page, "fetch", {
			configurable: true,
			value: () => {
				const status = statuses.shift() ?? 200;
				return Promise.resolve(
					Response.json(
						status === 200 ? { match: null, matches: [], recent: [] } : {},
						{ status }
					)
				);
			},
		});
	const settle = () => new Promise((done) => setImmediate(done));

	test("the list hears of the failed ask, and not once the page is left", async () => {
		answers(503, 200, 503);
		const heard: string[] = [];
		const page = new AbortController();
		const ask = watch.watchListAsker(
			() => heard.push("list"),
			page.signal,
			() => heard.push("failed")
		);
		await ask();
		await ask();
		page.abort();
		await ask();
		expect(heard).toEqual(["failed", "list"]);
	});

	test("one match says so, keeps asking, and says no more after an answer", async () => {
		answers(503, 200, 503);
		const shown: string[] = [];
		const stop = watch.followWatchMatch(
			"ab12",
			(watched) => shown.push(watched.state),
			() => () => undefined
		);
		await settle();
		expect(shown).toEqual(["failed"]);
		fire();
		await settle();
		fire();
		await settle();
		expect(shown).toEqual(["failed", "gone"]);
		stop();
	});

	test("a lost request is given up on, and the next one is sent", async () => {
		const timeout = spyOn(AbortSignal, "timeout").mockImplementation(() =>
			// A browser can say AbortError for the time limit too.
			AbortSignal.abort(new DOMException("Too long", "AbortError"))
		);
		let asked = 0;
		Object.defineProperty(page, "fetch", {
			configurable: true,
			value: (_url: URL, init: RequestInit) => {
				asked += 1;
				return init.signal?.aborted
					? Promise.reject(init.signal.reason)
					: new Promise(() => undefined);
			},
		});
		const shown: string[] = [];
		try {
			await watch.watchListAsker(
				() => shown.push("list"),
				new AbortController().signal,
				() => shown.push("list failed")
			)();
			const stop = watch.followWatchMatch(
				"ab12",
				(watched) => shown.push(watched.state),
				() => () => undefined
			);
			await settle();
			expect(shown).toEqual(["list failed", "failed"]);
			fire();
			await settle();
			expect(asked).toBe(3);
			stop();
			expect(timers.size).toBe(0);
		} finally {
			timeout.mockRestore();
		}
	});
});
