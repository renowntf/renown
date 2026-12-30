import { describe, expect, test } from "bun:test";

import {
	type FrameClock,
	frameWatch,
	SAMPLE_MS,
	type SceneKind,
	WARM_UP_MS,
} from "./frame-watch";

/** A page whose frames come as far apart as `gap` says, on a clock of its
 * own. */
function page() {
	let now = 0;
	let hide: () => void = () => undefined;
	const jobs = new Set<{ at: number; go: (time: number) => void }>();
	const plan = (at: number, go: (time: number) => void) => {
		const job = { at, go };
		jobs.add(job);
		return () => {
			jobs.delete(job);
		};
	};
	const state = {
		gap: 16,
		hidden: false,
		/** A scene draws one frame in this many. */
		oneIn: 1,
		open: true,
		slow: 0,
	};
	let frames = 0;
	const clock: FrameClock = {
		after: (ms, go) => plan(now + ms, go),
		frame: (go) => plan(now + state.gap, go),
		held: () => {
			frames += 1;
			return frames % state.oneIn !== 0;
		},
		hidden: () => state.hidden,
		onHidden: (go) => {
			hide = () => {
				go();
			};
			return () => {
				hide = () => undefined;
			};
		},
	};
	const watch = frameWatch(
		clock,
		() => state.open,
		() => {
			state.slow += 1;
			state.open = false;
		}
	);
	return {
		hide: () => {
			state.hidden = true;
			hide();
		},
		run: (ms: number) => {
			const end = now + ms;
			for (;;) {
				const next = [...jobs].sort((a, b) => a.at - b.at)[0];
				if (!next || next.at > end) {
					now = end;
					return;
				}
				jobs.delete(next);
				now = next.at;
				next.go(now);
			}
		},
		state,
		waiting: () => jobs.size,
		watch: (scene: SceneKind) => watch(scene),
	};
}

const WHOLE = WARM_UP_MS + SAMPLE_MS + 500;

describe("the frame rate of 3D scenes", () => {
	test("a slow scene marks the device", () => {
		const phone = page();
		phone.state.gap = 100;
		phone.watch("squad");
		phone.run(WHOLE);
		expect(phone.state.slow).toBe(1);
		expect(phone.waiting()).toBe(0);
	});

	test("a scene held back for the card is slow on a smooth page", () => {
		const phone = page();
		phone.state.oneIn = 10;
		phone.watch("merc");
		phone.run(WHOLE);
		expect(phone.state.slow).toBe(1);
		expect(phone.waiting()).toBe(0);
	});

	test("a quick gold bar does not vouch for the squad that comes later", () => {
		const phone = page();
		phone.watch("icon");
		phone.run(WHOLE);
		expect(phone.state.slow).toBe(0);
		phone.state.gap = 100;
		phone.watch("squad");
		phone.run(WHOLE);
		expect(phone.state.slow).toBe(1);
	});

	test("one long first frame does not end the measurement", () => {
		const phone = page();
		const long = SAMPLE_MS + 700;
		phone.state.gap = long;
		phone.watch("squad");
		phone.run(WARM_UP_MS + 2 * long + 20);
		expect(phone.state.slow).toBe(0);
		phone.state.gap = 250;
		phone.run(long + 1000);
		expect(phone.state.slow).toBe(1);
	});

	test("a scene that joins starts the measurement over", () => {
		const phone = page();
		phone.watch("icon");
		phone.run(WARM_UP_MS + SAMPLE_MS - 200);
		phone.state.gap = 100;
		phone.watch("squad");
		phone.run(WARM_UP_MS);
		expect(phone.state.slow).toBe(0);
		phone.run(SAMPLE_MS + 500);
		expect(phone.state.slow).toBe(1);
	});

	test("each kind of scene is measured once", () => {
		const phone = page();
		phone.watch("icon");
		phone.watch("icon");
		phone.run(WHOLE);
		phone.state.gap = 100;
		phone.watch("icon");
		expect(phone.waiting()).toBe(0);
		expect(phone.state.slow).toBe(0);
	});

	test("a hidden tab tells nothing, and the next scene measures again", () => {
		const phone = page();
		phone.state.gap = 1000;
		phone.watch("squad");
		phone.run(WARM_UP_MS + 1100);
		phone.hide();
		expect(phone.waiting()).toBe(0);
		phone.run(WHOLE);
		expect(phone.state.slow).toBe(0);
		phone.state.hidden = false;
		phone.watch("squad");
		phone.run(WHOLE + 2000);
		expect(phone.state.slow).toBe(1);
	});

	test("nothing is measured once the mode is settled", () => {
		const phone = page();
		phone.state.open = false;
		phone.watch("squad");
		expect(phone.waiting()).toBe(0);
	});
});
