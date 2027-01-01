import { describe, expect, test } from "bun:test";

import { firstThenRest } from "./podium-order";

/** A job for each name, ended by hand, and the order they were started in. */
function jobs() {
	const started: string[] = [];
	const ends = new Map<string, { bad: () => void; good: () => void }>();
	const go = (name: string) => {
		started.push(name);
		return new Promise<void>((resolve, reject) => {
			ends.set(name, { bad: () => reject(new Error(name)), good: resolve });
		});
	};
	return { ends, go, started };
}

const turn = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("first place goes first", () => {
	test("the others start when the first is done, both at once", async () => {
		const { ends, go, started } = jobs();
		const all = firstThenRest(["first", "second", "third"], go);
		await turn();
		expect(started).toEqual(["first"]);
		ends.get("first")?.good();
		await turn();
		expect(started).toEqual(["first", "second", "third"]);
		ends.get("second")?.good();
		ends.get("third")?.good();
		await all;
	});

	test("a first that fails does not keep the others away", async () => {
		const { ends, go, started } = jobs();
		firstThenRest(["first", "second"], go);
		ends.get("first")?.bad();
		await turn();
		expect(started).toEqual(["first", "second"]);
	});

	test("nor does one that takes too long", async () => {
		const { go, started } = jobs();
		firstThenRest(["first", "second"], go, 5);
		expect(started).toEqual(["first"]);
		await new Promise((resolve) => setTimeout(resolve, 40));
		expect(started).toEqual(["first", "second"]);
	});

	test("nobody on the podium: nothing to do", async () => {
		const { go, started } = jobs();
		await firstThenRest([], go);
		expect(started).toEqual([]);
	});
});
