import {
	afterEach,
	beforeAll,
	describe,
	expect,
	jest,
	setSystemTime,
	test,
} from "bun:test";
import { BOARD_GATE_KEEP_MS } from "@renown/game-data";

import type * as SharedModule from "./shared-answer";

// One shared API answer: unanswered until a read succeeds, answered with
// zero rows or one row as the API says, and unanswered again (closed) when a
// later read fails. Example data only.

let shared: typeof SharedModule;
const realFetch = globalThis.fetch;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	shared = await import("./shared-answer");
});

afterEach(() => {
	globalThis.fetch = realFetch;
	setSystemTime();
});

/** Answers every fetch with `body`, or fails it with null. */
function answerWith(body: unknown | null): void {
	globalThis.fetch = (() =>
		body === null
			? Promise.reject(new Error("offline"))
			: Promise.resolve(Response.json(body))) as unknown as typeof fetch;
}

/** Waits for a read's promise chain to settle. */
function settle(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Lets a read's promise chain run while the timers are fake: ten turns
 *  of the promise queue, enough for the fetch, its body and the publish. */
function flush(): Promise<void> {
	return Array.from({ length: 10 }).reduce<Promise<void>>(
		(chain) => chain.then(() => undefined),
		Promise.resolve()
	);
}

describe("an answer the page came with", () => {
	test("shows until the first read, which closes it when it fails", async () => {
		const read = rowsRead();
		const seeded = { answered: true, value: ["seeded"] };
		read.start(seeded);
		expect(read.get()).toBe(seeded);
		answerWith(null);
		const stop = read.watch(() => undefined);
		await settle();
		expect(read.get().answered).toBe(false);
		// Too late to start from it: a read has spoken.
		read.start(seeded);
		expect(read.get().answered).toBe(false);
		stop();
	});

	test("gives way to the API's own answer", async () => {
		const read = rowsRead();
		read.start({ answered: true, value: ["seeded"] });
		answerWith({ rows: ["fresh"] });
		const stop = read.watch(() => undefined);
		await settle();
		expect(read.get()).toEqual({ answered: true, value: ["fresh"] });
		read.start({ answered: true, value: ["seeded"] });
		expect(read.get().value).toEqual(["fresh"]);
		stop();
	});
});

function rowsRead() {
	return shared.sharedRead(
		"/api/test/rows",
		(body) =>
			Array.isArray((body as { rows?: unknown } | null)?.rows)
				? ((body as { rows: unknown[] }).rows as string[])
				: [],
		[] as string[]
	);
}

describe("sharedRead", () => {
	test("zero rows and one row, as the API answers", async () => {
		const empty = rowsRead();
		answerWith({ rows: [] });
		const stop = empty.watch(() => undefined);
		await settle();
		expect(empty.get()).toEqual({ answered: true, value: [] });
		stop();

		const one = rowsRead();
		answerWith({ rows: ["a"] });
		const stopOne = one.watch(() => undefined);
		await settle();
		expect(one.get()).toEqual({ answered: true, value: ["a"] });
		stopOne();
	});

	test("a failed read after an answer publishes the unanswered state", async () => {
		setSystemTime(new Date(0));
		const read = rowsRead();
		let published = 0;
		answerWith({ rows: ["a"] });
		const stop = read.watch(() => {
			published += 1;
		});
		await settle();
		expect(read.get().answered).toBe(true);

		setSystemTime(new Date(BOARD_GATE_KEEP_MS));
		answerWith(null);
		const stopLater = read.watch(() => undefined);
		await settle();
		expect(read.get()).toBe(read.unanswered);
		expect(published).toBe(2);
		stop();
		stopLater();
	});

	test("a failed read is tried again by itself while somebody watches", async () => {
		jest.useFakeTimers();
		try {
			const read = rowsRead();
			answerWith(null);
			const stop = read.watch(() => undefined);
			await flush();
			expect(read.get()).toBe(read.unanswered);

			// The API is back: the retry brings the answer with no new watch.
			answerWith({ rows: ["a"] });
			jest.advanceTimersByTime(shared.SHARED_RETRY_SOON_MS);
			await flush();
			expect(read.get()).toEqual({ answered: true, value: ["a"] });
			stop();
		} finally {
			jest.useRealTimers();
		}
	});

	test("nobody watching: a failed read is not tried again", async () => {
		jest.useFakeTimers();
		try {
			const read = rowsRead();
			let fetches = 0;
			globalThis.fetch = (() => {
				fetches += 1;
				return Promise.reject(new Error("offline"));
			}) as unknown as typeof fetch;
			const stop = read.watch(() => undefined);
			await flush();
			stop();
			jest.advanceTimersByTime(BOARD_GATE_KEEP_MS * 3);
			await flush();
			expect(fetches).toBe(1);
		} finally {
			jest.useRealTimers();
		}
	});

	test("the last watcher leaving drops the retry, so a new watch keeps its own pace", async () => {
		jest.useFakeTimers();
		try {
			const read = rowsRead();
			let fetches = 0;
			globalThis.fetch = (() => {
				fetches += 1;
				return Promise.reject(new Error("offline"));
			}) as unknown as typeof fetch;
			const stop = read.watch(() => undefined);
			await flush();
			stop();
			jest.advanceTimersByTime(1000);
			const stopAgain = read.watch(() => undefined);
			await flush();
			expect(fetches).toBe(2);
			// The first watch's soon retry is gone: the second failure in a row
			// waits a whole keep.
			jest.advanceTimersByTime(shared.SHARED_RETRY_SOON_MS);
			await flush();
			expect(fetches).toBe(2);
			jest.advanceTimersByTime(BOARD_GATE_KEEP_MS);
			await flush();
			expect(fetches).toBe(3);
			stopAgain();
		} finally {
			jest.useRealTimers();
		}
	});

	test("a slow older read that fails late does not undo a newer answer", async () => {
		setSystemTime(new Date(0));
		const read = rowsRead();
		let failOlder: (reason: Error) => void = () => undefined;
		globalThis.fetch = (() =>
			new Promise((_resolve, reject) => {
				failOlder = reject;
			})) as unknown as typeof fetch;
		const stop = read.watch(() => undefined);

		setSystemTime(new Date(BOARD_GATE_KEEP_MS));
		answerWith({ rows: ["a"] });
		const stopLater = read.watch(() => undefined);
		await settle();
		expect(read.get()).toEqual({ answered: true, value: ["a"] });

		failOlder(new Error("timed out"));
		await settle();
		expect(read.get()).toEqual({ answered: true, value: ["a"] });
		stop();
		stopLater();
	});

	test("a failed first read stays unanswered and says that it failed", async () => {
		const read = rowsRead();
		let told = 0;
		answerWith(null);
		const stop = read.watch(() => {
			told += 1;
		});
		expect(read.failed()).toBe(false);
		await settle();
		expect(read.get()).toBe(read.unanswered);
		expect(read.failed()).toBe(true);
		expect(told).toBe(1);
		stop();
	});

	test("asked again by hand: on its way, then the answer", async () => {
		const read = rowsRead();
		answerWith(null);
		const stop = read.watch(() => undefined);
		await settle();
		answerWith({ rows: ["a"] });
		read.again();
		expect(read.failed()).toBe(false);
		await settle();
		expect(read.get()).toEqual({ answered: true, value: ["a"] });
		expect(read.failed()).toBe(false);
		stop();
	});

	test("the wait of a screen: loading, failed, ready", () => {
		const read = rowsRead();
		const status = (answered: boolean, failed: boolean) =>
			shared.sharedLoad(read, answered, failed).status;
		expect(status(false, false)).toBe("loading");
		expect(status(false, true)).toBe("error");
		expect(status(true, false)).toBe("ready");
	});
});
