import { describe, expect, test } from "bun:test";

import { type Arrivals, arrive } from "./lineup-stage-arrive";

/** Lets everything that can go on do so. */
const settle = () => new Promise((done) => setTimeout(done, 0));

/** A stage whose mercs become ready when the test says so. */
function stage(more: Partial<Arrivals<string, string>> = {}) {
	const ready = new Map<string, (merc: string | null) => void>();
	const stood: (string | null)[][] = [];
	return {
		arrivals: {
			kept: () => null,
			make: (figure: string) =>
				new Promise<string | null>((done) => ready.set(figure, done)),
			oneByOne: () => true,
			stale: () => false,
			stand: (mercs: readonly (string | null)[]) => stood.push([...mercs]),
			...more,
		},
		finish: async (figure: string, merc: string | null = figure) => {
			ready.get(figure)?.(merc);
			await settle();
		},
		stood,
	};
}

describe("arrive", () => {
	test("a merc stands while the others are on their way", async () => {
		const { arrivals, finish, stood } = stage();
		const all = arrive(["scout", "heavy", "spy"], arrivals);
		await finish("heavy");
		expect(stood).toEqual([[null, "heavy", null]]);
		await finish("scout");
		expect(stood).toHaveLength(2);
		// The last one is the caller's to stand up, with everybody.
		await finish("spy");
		expect(stood).toHaveLength(2);
		expect(await all).toEqual(["scout", "heavy", "spy"]);
	});

	test("one whose model did not come holds nobody up", async () => {
		const { arrivals, finish, stood } = stage();
		const all = arrive(["scout", "heavy"], arrivals);
		await finish("scout", null);
		expect(stood).toEqual([]);
		await finish("heavy");
		expect(await all).toEqual([null, "heavy"]);
	});

	test("those who stay are there when a new one comes", async () => {
		let stay: (merc: string) => void = () => undefined;
		const { arrivals, finish, stood } = stage({
			kept: (figure) =>
				figure === "you"
					? new Promise((done) => {
							stay = done;
						})
					: null,
		});
		const all = arrive(["you", "heavy", "spy"], arrivals);
		await finish("heavy");
		expect(stood).toEqual([]);
		stay("you");
		await settle();
		expect(stood).toEqual([["you", "heavy", null]]);
		await finish("spy");
		expect(await all).toEqual(["you", "heavy", "spy"]);
	});

	test("a squad that changes, or is not wanted any more, stands nobody early", async () => {
		for (const more of [{ oneByOne: () => false }, { stale: () => true }]) {
			const { arrivals, finish, stood } = stage(more);
			const all = arrive(["scout", "heavy"], arrivals);
			// biome-ignore lint/performance/noAwaitInLoops: one stage at a time
			await finish("scout");
			await finish("heavy");
			expect(stood).toEqual([]);
			expect(await all).toEqual(["scout", "heavy"]);
		}
	});
});
