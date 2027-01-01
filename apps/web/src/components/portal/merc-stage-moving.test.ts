import { describe, expect, test } from "bun:test";

import { createTurnControl } from "./merc-stage-turn";
import { createViewControl } from "./merc-stage-view";

/** As much of a canvas as the controls touch. */
function canvasOf() {
	return Object.assign(new EventTarget(), {
		clientHeight: 400,
		setPointerCapture: () => undefined,
		toggleAttribute: () => true,
	}) as unknown as HTMLCanvasElement;
}

function send(canvas: HTMLCanvasElement, type: string, fields: object = {}) {
	canvas.dispatchEvent(
		Object.assign(new Event(type, { cancelable: true }), {
			button: 0,
			clientX: 0,
			clientY: 0,
			isPrimary: true,
			pointerId: 1,
			pointerType: "mouse",
			...fields,
		})
	);
}

/** How many pictures until the control is still again. */
function picturesToRest(control: {
	moving: () => boolean;
	step: (delta: number) => unknown;
}) {
	let pictures = 0;
	while (control.moving() && pictures < 1000) {
		control.step(1 / 60);
		pictures += 1;
	}
	return pictures;
}

describe("whether a hand moves the merc, so every frame is drawn (#322)", () => {
	test("a drag moves him, and so does his coast after it, until it is over", () => {
		const canvas = canvasOf();
		const turn = createTurnControl(canvas, 0, false);
		expect(turn.moving()).toBe(false);
		send(canvas, "pointerdown");
		expect(turn.moving()).toBe(true);
		send(canvas, "pointermove", { clientX: 20 });
		send(canvas, "pointerup");
		expect(turn.moving()).toBe(true);
		const pictures = picturesToRest(turn);
		expect(pictures).toBeGreaterThan(10);
		expect(pictures).toBeLessThan(200);
	});

	test("a click's spin moves him once round", () => {
		const turn = createTurnControl(canvasOf(), 0, false);
		turn.spin();
		expect(turn.moving()).toBe(true);
		expect(picturesToRest(turn)).toBeLessThan(200);
		expect(turn.step(1 / 60)).toBeCloseTo(Math.PI * 2);
	});

	test("a turn of the wheel moves the view until it is there", () => {
		const canvas = canvasOf();
		const view = createViewControl(canvas, false);
		expect(view.moving()).toBe(false);
		send(canvas, "wheel", { deltaMode: 0, deltaY: -300 });
		expect(view.moving()).toBe(true);
		expect(picturesToRest(view)).toBeLessThan(200);
		expect(view.step(1 / 60).zoom).toBeCloseTo(Math.exp(0.45), 2);
	});
});
