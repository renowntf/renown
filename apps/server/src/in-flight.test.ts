import { describe, expect, test } from "bun:test";

import { inFlight } from "./lib/in-flight";

/** Builds that wait until the test lets them go. */
function builds() {
	const waiting: PromiseWithResolvers<string>[] = [];
	return {
		build: () => {
			const next = Promise.withResolvers<string>();
			waiting.push(next);
			return next.promise;
		},
		waiting,
	};
}

describe("work in flight", () => {
	test("requests at the same moment wait for one build", async () => {
		const { build, waiting } = builds();
		const work = inFlight<string>();
		const first = work.share("a", build);
		const second = work.share("a", build);
		const other = work.share("b", build);
		expect(waiting).toHaveLength(2);
		waiting[0]?.resolve("one");
		waiting[1]?.resolve("two");
		expect(await Promise.all([first, second, other])).toEqual([
			"one",
			"one",
			"two",
		]);
	});

	test("an answer is not kept for the next request", async () => {
		const work = inFlight<number>();
		let count = 0;
		const build = () => {
			count += 1;
			return Promise.resolve(count);
		};
		expect(await work.share("a", build)).toBe(1);
		expect(await work.share("a", build)).toBe(2);
	});

	test("a failed build is not shared with the next request", async () => {
		const work = inFlight<string>();
		const failed = work.share("a", () => Promise.reject(new Error("down")));
		await expect(failed).rejects.toThrow("down");
		expect(await work.share("a", () => Promise.resolve("up"))).toBe("up");
	});

	test("after forget a request starts its own build", async () => {
		const { build, waiting } = builds();
		const work = inFlight<string>();
		const before = work.share("a", build);
		work.forget();
		const after = work.share("a", build);
		waiting[0]?.resolve("old");
		expect(await before).toBe("old");
		// The old build's end leaves the newer one shared.
		const joined = work.share("a", build);
		expect(waiting).toHaveLength(2);
		waiting[1]?.resolve("new");
		expect(await Promise.all([after, joined])).toEqual(["new", "new"]);
	});
});
