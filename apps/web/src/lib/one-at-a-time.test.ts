import { expect, test } from "bun:test";

import { oneAtATime } from "./one-at-a-time";

test("one goes at a time, and then only the newest", async () => {
	const sent: string[] = [];
	const answers: (() => void)[] = [];
	const put = oneAtATime((value: string) => {
		sent.push(value);
		return new Promise<void>((resolve) => answers.push(resolve));
	});
	const first = put("item down");
	void put("two items down");
	const last = put("taken back");
	expect(sent).toEqual(["item down"]);

	answers[0]?.();
	await new Promise((resolve) => setTimeout(resolve, 0));
	expect(sent).toEqual(["item down", "taken back"]);
	answers[1]?.();
	await Promise.all([first, last]);

	// Nothing waits any more: the next one goes at once.
	void put("item down again");
	expect(sent).toHaveLength(3);
});
