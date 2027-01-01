import { expect, jest, test } from "bun:test";

import { LONGEST_MS, mercComing, mercsIn } from "./merc-first";

/** Whether the wait is over, as it stands now. */
async function goes(wait: Promise<void>): Promise<boolean> {
	let over = false;
	wait.then(() => {
		over = true;
	});
	await Promise.resolve();
	await Promise.resolve();
	return over;
}

test("with no merc on his way nothing waits", async () => {
	expect(await goes(mercsIn())).toBe(true);
});

test("the small pictures wait until every merc stands", async () => {
	const first = mercComing();
	const second = mercComing();
	const wait = mercsIn();
	first();
	// Said twice, it does not stand in for the other one.
	first();
	expect(await goes(wait)).toBe(false);
	second();
	expect(await goes(wait)).toBe(true);
	expect(await goes(mercsIn())).toBe(true);
});

test("a merc who never comes does not hold them up for good", async () => {
	jest.useFakeTimers();
	try {
		mercComing();
		const wait = mercsIn();
		jest.advanceTimersByTime(LONGEST_MS - 1);
		expect(await goes(wait)).toBe(false);
		jest.advanceTimersByTime(1);
		expect(await goes(wait)).toBe(true);
	} finally {
		jest.useRealTimers();
	}
});
