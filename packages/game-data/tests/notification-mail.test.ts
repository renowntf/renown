import { describe, expect, test } from "bun:test";

import { parseMailAnswer } from "../src/notification-mail";

describe("the monthly report setting", () => {
	test("reads an answer and drops what is not part of it", () => {
		expect(
			parseMailAnswer({
				address: "confirmed",
				monthly: true,
				other: 1,
				steam: true,
			})
		).toEqual({ address: "confirmed", monthly: true, steam: true });
	});

	test("an answer it does not know is no answer", () => {
		expect(parseMailAnswer(null)).toBeNull();
		expect(parseMailAnswer({ monthly: true, steam: true })).toBeNull();
		expect(
			parseMailAnswer({ address: "other", monthly: true, steam: true })
		).toBeNull();
		expect(
			parseMailAnswer({ address: "none", monthly: "yes", steam: true })
		).toBeNull();
	});
});
