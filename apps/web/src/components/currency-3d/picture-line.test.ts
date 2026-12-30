import { describe, expect, test } from "bun:test";

import { markDrawing, pictureLine } from "./picture-line";

/** A line that writes down what it does; `card.done` is the graphics card. */
function line() {
	const log: string[] = [];
	const card = { done: false };
	const pictures = pictureLine<string>({
		copy: (picture) => log.push(`copy ${picture}`),
		draw: (picture) => log.push(`draw ${picture}`),
		mark: () => () => card.done,
	});
	return { card, log, pictures };
}

describe("pictureLine", () => {
	test("copies a picture only once the card has finished it", () => {
		const { card, log, pictures } = line();
		pictures.step(() => ["a"]);
		pictures.step(() => ["b"]);
		expect(log).toEqual(["draw a"]);
		card.done = true;
		pictures.step(() => []);
		expect(log).toEqual(["draw a", "copy a"]);
	});

	test("draws one picture at a time, in order", () => {
		const { card, log, pictures } = line();
		card.done = true;
		pictures.step(() => ["a", "b"]);
		pictures.step(() => ["never"]);
		pictures.step(() => ["c"]);
		expect(log).toEqual(["draw a", "copy a", "draw b", "copy b", "draw c"]);
	});

	test("forgets its pictures when it is cleared", () => {
		const { card, log, pictures } = line();
		pictures.step(() => ["a", "b"]);
		pictures.clear();
		card.done = true;
		pictures.step(() => []);
		expect(log).toEqual(["draw a"]);
	});
});

describe("markDrawing", () => {
	/** The few calls it makes, on a card that signals when told to. */
	function gl(fence: object | null) {
		const state = { deleted: 0, status: 0 };
		const context = {
			deleteSync: () => {
				state.deleted += 1;
			},
			fenceSync: () => fence,
			flush: () => undefined,
			getSyncParameter: () => state.status,
			SIGNALED: 1,
		};
		return { context: context as unknown as WebGL2RenderingContext, state };
	}

	test("is finished when the card says so, and frees its mark", () => {
		const { context, state } = gl({});
		const finished = markDrawing(context);
		expect(finished()).toBe(false);
		expect(state.deleted).toBe(0);
		state.status = 1;
		expect(finished()).toBe(true);
		expect(state.deleted).toBe(1);
	});

	test("does not wait on a lost context", () => {
		expect(markDrawing(gl(null).context)()).toBe(true);
	});
});
