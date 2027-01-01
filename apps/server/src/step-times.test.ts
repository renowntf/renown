import { describe, expect, test } from "bun:test";
import { Effect } from "effect";

import { type StepTimes, slowestSteps, timed } from "./lib/step-times";

describe("step times", () => {
	test("a step keeps its answer and its time", async () => {
		const times: StepTimes = new Map();
		const answer = await Effect.runPromise(
			Effect.promise(async () => {
				await new Promise((done) => setTimeout(done, 20));
				return "kept";
			}).pipe(timed(times, "run"))
		);
		expect(answer).toBe("kept");
		expect(times.get("run")).toBeGreaterThanOrEqual(15);
	});

	test("a step that fails still fails, and is timed", async () => {
		const times: StepTimes = new Map();
		const error = await Effect.runPromise(
			Effect.fail("no database").pipe(timed(times, "run"), Effect.flip)
		);
		expect(error).toBe("no database");
		expect(times.has("run")).toBe(true);
	});

	test("the slowest steps come first, without the ones that took no time", () => {
		const times: StepTimes = new Map([
			["levels", 4],
			["honors", 0],
			["run", 120],
		]);
		expect(slowestSteps(times)).toEqual(["run 120", "levels 4"]);
	});

	test("a request names at most twelve steps", () => {
		const times: StepTimes = new Map(
			Array.from({ length: 20 }, (_, index) => [`step${index}`, index + 1])
		);
		expect(slowestSteps(times)).toHaveLength(12);
		expect(slowestSteps(times)[0]).toBe("step19 20");
	});
});
