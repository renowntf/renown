import { describe, expect, test } from "bun:test";
import { showcaseOffer } from "./showcase-offer";

describe("showcase picker offer", () => {
	test("offers only what the API keeps, in the Book's order", () => {
		expect(
			showcaseOffer(
				["grade:1", "coin:robot-spotter:0", "collector:6", "robot:spy"],
				["robot:spy", "coin:robot-spotter:0", "collector:5"]
			)
		).toEqual(["coin:robot-spotter:0", "robot:spy", "collector:5"]);
	});

	test("without the API's list it offers what the page counts", () => {
		expect(showcaseOffer(["grade:1", "robot:spy"], null)).toEqual([
			"grade:1",
			"robot:spy",
		]);
	});
});
