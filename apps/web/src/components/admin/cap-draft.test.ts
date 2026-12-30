import { describe, expect, test } from "bun:test";

import { capField } from "./cap-draft";

describe("The field of the server cap", () => {
	test("follows the cap another admin set, until somebody types", () => {
		expect(capField(null, 10)).toEqual({ from: 10, typed: "10" });
		expect(capField(null, 4)).toEqual({ from: 4, typed: "4" });
	});

	test("a typed number keeps the cap it was typed over", () => {
		const draft = { ...capField(null, 10), typed: "12" };
		expect(capField(draft, 4)).toEqual({ from: 10, typed: "12" });
	});
});
