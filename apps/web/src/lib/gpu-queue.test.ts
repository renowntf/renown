import { describe, expect, test } from "bun:test";

import { contextsLeaving, markDrawing } from "./gpu-queue";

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

describe("contextsLeaving", () => {
	/** A context whose card is finished when told to. */
	function context() {
		const state = { done: false, dropped: 0, lost: false };
		const gl = {
			deleteSync: () => undefined,
			fenceSync: () => ({}),
			flush: () => undefined,
			getExtension: () => ({
				loseContext: () => {
					state.dropped += 1;
					state.lost = true;
				},
			}),
			getSyncParameter: () => (state.done ? 1 : 0),
			isContextLost: () => state.lost,
			SIGNALED: 1,
		} as unknown as WebGL2RenderingContext;
		return { gl, state };
	}

	/** The door out, and a way to run the check it asked for. */
	function door() {
		const checks: (() => void)[] = [];
		const letGo = contextsLeaving((check) => checks.push(check));
		return { check: () => checks.shift()?.(), checks, letGo };
	}

	test("a context goes only once the card is done with it", () => {
		const { check, checks, letGo } = door();
		const { gl, state } = context();
		letGo(gl);
		check();
		expect(state.dropped).toBe(0);
		state.done = true;
		check();
		expect(state.dropped).toBe(1);
		// Nothing is left to ask about.
		expect(checks).toHaveLength(0);
	});

	test("a context the browser took meanwhile is forgotten", () => {
		const { check, checks, letGo } = door();
		const { gl, state } = context();
		letGo(gl);
		state.lost = true;
		check();
		expect(state.dropped).toBe(0);
		expect(checks).toHaveLength(0);
	});

	test("the oldest goes at once when too many wait", () => {
		const { checks, letGo } = door();
		const all = Array.from({ length: 5 }, context);
		for (const { gl } of all) {
			letGo(gl);
		}
		expect(all.map(({ state }) => state.dropped)).toEqual([1, 0, 0, 0, 0]);
		// One check for all of them.
		expect(checks).toHaveLength(1);
	});
});
