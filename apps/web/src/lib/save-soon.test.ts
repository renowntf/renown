import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";

import { saveSoon } from "./save-soon";

/** A saver whose sends are written down and answered by hand. */
function setup() {
	const sent: string[] = [];
	const answers: ((took: boolean) => void)[] = [];
	const saver = saveSoon<string>({
		gapMs: 1000,
		pauseMs: 400,
		send: (value) => {
			sent.push(value);
			return new Promise((answer) => answers.push(answer));
		},
	});
	return { answers, saver, sent };
}

beforeEach(() => {
	jest.useFakeTimers({ now: 1_000_000 });
});
afterEach(() => {
	jest.useRealTimers();
});

describe("saveSoon", () => {
	test("the first change is sent in the press itself", () => {
		const { saver, sent } = setup();
		saver.change("a");
		expect(sent).toEqual(["a"]);
	});

	test("changes right after it go together, once the gap is over", () => {
		const { saver, sent } = setup();
		saver.change("a");
		jest.advanceTimersByTime(100);
		saver.change("b");
		jest.advanceTimersByTime(100);
		saver.change("c");
		jest.advanceTimersByTime(799);
		expect(sent).toEqual(["a"]);
		jest.advanceTimersByTime(1);
		expect(sent).toEqual(["a", "c"]);
		// Idle again: the next one goes at once.
		jest.advanceTimersByTime(1000);
		saver.change("d");
		expect(sent).toEqual(["a", "c", "d"]);
	});

	test("leaving sends what waits, once", () => {
		const { saver, sent } = setup();
		saver.change("a");
		saver.change("b");
		void saver.flush();
		expect(sent).toEqual(["a", "b"]);
		jest.advanceTimersByTime(5000);
		expect(sent).toEqual(["a", "b"]);
	});

	test("a flush waits for the save under way and hears a refusal", async () => {
		const { answers, saver } = setup();
		saver.change("a");
		const flushed = saver.flush();
		answers[0]?.(false);
		expect(await flushed).toBe(false);
		// That refusal is over: nothing waits now.
		expect(await saver.flush()).toBe(true);
	});

	test("a save the API put off is sent again after the gap", () => {
		const { saver, sent } = setup();
		saver.change("a");
		saver.later("a");
		jest.advanceTimersByTime(999);
		expect(sent).toEqual(["a"]);
		jest.advanceTimersByTime(1);
		expect(sent).toEqual(["a", "a"]);
	});
});
