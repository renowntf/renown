import { describe, expect, test } from "bun:test";

import { NO_SUCH_CALL_UP, readCallUpAnswer } from "./call-up";

describe("readCallUpAnswer", () => {
	test("a sender comes back with a clean name and number", () => {
		expect(
			readCallUpAnswer(200, { name: " Example\u0007 Sergeant ", number: 7 })
		).toEqual({ name: "Example Sergeant", number: 7 });
	});

	test("a sender with no usable name is no answer", () => {
		expect(readCallUpAnswer(200, { name: "  ", number: 7 })).toBeNull();
		expect(readCallUpAnswer(200, null)).toBeNull();
	});

	test("the API's own 404 says nobody has the link", () => {
		expect(readCallUpAnswer(404, { error: "No such call-up" })).toBe(
			NO_SUCH_CALL_UP
		);
	});

	test("any other failure is not a verdict on the link", () => {
		expect(readCallUpAnswer(404, null)).toBeNull();
		expect(readCallUpAnswer(404, { error: "Not in the mock API" })).toBeNull();
		expect(readCallUpAnswer(400, { error: "Invalid call-up link" })).toBeNull();
		expect(readCallUpAnswer(503, { error: "No such call-up" })).toBeNull();
	});
});
