import { describe, expect, test } from "bun:test";

import { paceOf, stageHeld } from "./stage-pace";

/** A stage asked for a picture every 16 ms for `ms`, on a card that takes
 * `takes` ms for each and does them one after the other. */
function run(takes: number, ms: number) {
	let now = 0;
	let busyUntil = 0;
	const drawnAt: number[] = [];
	let behind = 0;
	const pace = paceOf(
		() => {
			const done = busyUntil;
			return () => now >= done;
		},
		() => now
	);
	for (; now < ms; now += 16) {
		if (pace.free()) {
			busyUntil = Math.max(busyUntil, now) + takes;
			drawnAt.push(now);
			pace.drawn();
		}
		behind = Math.max(behind, busyUntil - now);
	}
	return { behind, drawnAt, held: stageHeld(now) };
}

describe("the pace of a stage", () => {
	test("a quick card draws every frame after the first few", () => {
		const { drawnAt } = run(8, 1600);
		expect(drawnAt.length).toBeGreaterThan(96);
	});

	test("a card a few frames behind is not held back", () => {
		// 16 ms a picture, but each shows 80 ms after it was asked for.
		let now = 0;
		let drawn = 0;
		const pace = paceOf(
			() => {
				const done = now + 80;
				return () => now >= done;
			},
			() => now
		);
		for (; now < 1600; now += 16) {
			if (pace.free()) {
				drawn += 1;
				pace.drawn();
			}
		}
		expect(drawn).toBeGreaterThan(94);
	});

	test("a slow card gets one picture at a time, and a rest after it", () => {
		const { behind, drawnAt, held } = run(250, 5000);
		expect(behind).toBeLessThanOrEqual(250);
		const gaps = drawnAt
			.slice(1)
			.map((at, index) => at - (drawnAt[index] ?? 0));
		expect(Math.min(...gaps)).toBeGreaterThanOrEqual(500);
		expect(Math.max(...gaps)).toBeLessThan(560);
		expect(held).toBe(true);
	});

	test("a card that gets quick draws every frame again", () => {
		let now = 0;
		let takes = 300;
		const pace = paceOf(
			() => {
				const done = now + takes;
				return () => now >= done;
			},
			() => now
		);
		let drawn = 0;
		for (; now < 3200; now += 16) {
			if (now >= 1600) {
				takes = 8;
			}
			if (pace.free()) {
				drawn += now >= 2400 ? 1 : 0;
				pace.drawn();
			}
		}
		expect(drawn).toBe(50);
	});

	test("a stage that stopped asking is not held for ever", () => {
		const pace = paceOf(
			() => () => false,
			() => 100_000
		);
		pace.drawn();
		expect(pace.free()).toBe(false);
		expect(stageHeld(100_500)).toBe(true);
		expect(stageHeld(102_000)).toBe(false);
	});
});
