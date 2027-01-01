import { describe, expect, test } from "bun:test";

import { type LoopClock, stageLoop } from "./stage-loop";

/** A screen of `hz`, and timers, run by hand. */
function screen(hz: number) {
	const frameMs = 1000 / hz;
	let now = 0;
	let asked: (() => void) | null = null;
	let timer: { at: number; go: () => void } | null = null;
	let frames = 0;
	const clock: LoopClock = {
		after: (ms, go) => {
			timer = { at: now + ms, go };
			return () => {
				timer = null;
			};
		},
		frame: (go) => {
			asked = go;
			return () => {
				asked = null;
			};
		},
		now: () => now,
	};
	return {
		clock,
		/** Frames the page was woken for. */
		frames: () => frames,
		now: () => now,
		run(count: number) {
			for (let n = 0; n < count; n++) {
				const next = now + frameMs;
				if (timer && timer.at <= next) {
					const { at, go } = timer;
					timer = null;
					now = at;
					go();
				}
				now = next;
				const go = asked;
				asked = null;
				if (go) {
					frames += 1;
					go();
				}
			}
		},
		work(ms: number) {
			now += ms;
		},
	};
}

/** A stage that draws when 33 ms went by, as the 3D stages do. */
function stage(hz: number) {
	const page = screen(hz);
	const pictures: number[] = [];
	const loop = stageLoop(() => {
		const last = pictures.at(-1);
		if (last !== undefined && page.now() - last < 33) {
			return false;
		}
		pictures.push(page.now());
		return true;
	}, page.clock);
	return { loop, page, pictures };
}

describe("stageLoop", () => {
	test("a 60 Hz screen: every second frame, each with a picture", () => {
		const { loop, page, pictures } = stage(60);
		loop.start();
		page.run(60);
		expect(pictures).toHaveLength(30);
		expect(page.frames()).toBe(30);
	});

	test("a 144 Hz screen: the same pictures, and most frames left alone", () => {
		const { loop, page, pictures } = stage(144);
		loop.start();
		page.run(144);
		expect(pictures).toHaveLength(29);
		expect(page.frames()).toBeLessThan(144 / 2);
	});

	test("a picture that took long is followed by the next frame", () => {
		const page = screen(60);
		let steps = 0;
		const loop = stageLoop(() => {
			steps += 1;
			page.work(40);
			return true;
		}, page.clock);
		loop.start();
		page.run(5);
		expect(steps).toBe(5);
	});

	test("stops for good, also from inside a step, and starts once", () => {
		const { loop, page, pictures } = stage(60);
		loop.start();
		loop.start();
		page.run(1);
		loop.stop();
		page.run(10);
		expect(pictures).toHaveLength(1);

		const other = screen(60);
		let steps = 0;
		const own: ReturnType<typeof stageLoop> = stageLoop(() => {
			steps += 1;
			own.stop();
			return true;
		}, other.clock);
		own.start();
		other.run(10);
		expect(steps).toBe(1);
	});
});
