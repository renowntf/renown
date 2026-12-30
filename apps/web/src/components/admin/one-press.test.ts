import { describe, expect, test } from "bun:test";

import type { ChatResult } from "../chat/chat-api";
import { onePress } from "./one-press";

// The buttons of the staff lists: one action at a time, and a refusal reads
// the list again too.

const REFUSED: ChatResult<string> = {
	error: "Already closed",
	ok: false,
	status: 404,
};

/** What a press said and read, in order. */
function page() {
	const seen: string[] = [];
	return {
		press: {
			done: "Closed.",
			read: (data: string | null) => seen.push(`read ${data}`),
			say: (words: string) => seen.push(words),
		},
		seen,
	};
}

describe("One press of a staff button", () => {
	test("two presses act once, and the next one works again", async () => {
		const { press, seen } = page();
		const run = onePress();
		let acted = 0;
		let answer: (result: ChatResult<string>) => void = () => undefined;
		const action = () => {
			acted += 1;
			return new Promise<ChatResult<string>>((resolve) => {
				answer = resolve;
			});
		};
		const first = run(action, press);
		await run(action, press);
		expect(acted).toBe(1);
		answer({ data: "list", ok: true });
		await first;
		expect(seen).toEqual(["Closed.", "read list"]);
		const second = run(action, press);
		expect(acted).toBe(2);
		answer(REFUSED);
		await second;
	});

	test("a refusal is said, and the list is read again", async () => {
		const { press, seen } = page();
		await onePress()(() => Promise.resolve(REFUSED), press);
		expect(seen).toEqual(["Already closed", "read null"]);
	});

	test("an action that broke does not lock the buttons", async () => {
		const { press, seen } = page();
		const run = onePress();
		await expect(
			run(() => Promise.reject(new Error("broken")), press)
		).rejects.toThrow("broken");
		await run(() => Promise.resolve(REFUSED), press);
		expect(seen).toHaveLength(2);
	});
});
