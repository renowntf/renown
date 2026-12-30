import { describe, expect, test } from "bun:test";

import { type DutyState, dutyCardReader } from "./daily-duty-card";

// What the daily duty card shows after a failure, a late answer and a punch.

const card = (streak: number, today: boolean) => ({
	best: 6,
	boostUntil: null,
	rerolls: 0,
	slips: 0,
	streak,
	today,
	todayBy: today ? "site" : null,
	total: 10,
});

/** A page whose answers arrive when the test sends them. */
function page() {
	const waiting: ((answer: Response | Error) => void)[] = [];
	const shown: DutyState[] = [];
	const reader = dutyCardReader(
		() =>
			new Promise<Response>((resolve, reject) => {
				waiting.push((answer) =>
					answer instanceof Error ? reject(answer) : resolve(answer)
				);
			}),
		(state) => shown.push(state)
	);
	return {
		answer: (at: number, body: unknown, status = 200) =>
			waiting[at]?.(Response.json(body, { status })),
		drop: (at: number) => waiting[at]?.(new TypeError("offline")),
		now: () => shown.at(-1),
		reader,
		sent: () => waiting.length,
	};
}

describe("daily duty card", () => {
	test("a failed first answer is a failure, and another try clears it", async () => {
		const { answer, drop, now, reader } = page();
		const first = reader.read();
		drop(0);
		await first;
		expect(now()?.failed).toBe(true);
		const second = reader.read();
		expect(now()?.failed).toBe(false);
		answer(1, card(2, false));
		await second;
		expect(now()?.duty?.streak).toBe(2);
		const third = reader.read();
		answer(2, { error: "Daily duty is not available right now" }, 503);
		await third;
		expect(now()?.duty?.streak).toBe(2);
		expect(now()?.failed).toBe(false);
	});

	test("an answer asked for before the punch does not undo it", async () => {
		const { answer, now, reader } = page();
		const first = reader.read();
		answer(0, card(2, false));
		await first;
		const late = reader.read();
		const punch = reader.punch();
		answer(2, card(3, true));
		expect((await punch)?.streak).toBe(3);
		answer(1, card(2, false));
		await late;
		expect(now()?.duty).toMatchObject({ streak: 3, today: true });
		expect(now()?.busy).toBe(false);
	});

	test("two presses send one punch", async () => {
		const { answer, now, reader, sent } = page();
		const punch = reader.punch();
		expect(await reader.punch()).toBeNull();
		expect(sent()).toBe(1);
		answer(0, { error: "no" }, 503);
		expect(await punch).toBeNull();
		expect(now()?.busy).toBe(false);
	});

	test("a new day opens the card again", async () => {
		const { answer, now, reader } = page();
		const first = reader.read();
		answer(0, card(3, true));
		await first;
		const next = reader.read();
		answer(1, card(3, false));
		await next;
		expect(now()?.duty?.today).toBe(false);
	});

	test("an account without Steam is no failure", async () => {
		const { answer, now, reader } = page();
		const read = reader.read();
		answer(0, { code: "STEAM_REQUIRED", feature: "daily-duty" }, 409);
		await read;
		expect(now()).toMatchObject({ failed: false, steam: "daily-duty" });
	});
});
