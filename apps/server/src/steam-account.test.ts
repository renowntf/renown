import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";

import { storedUserIds } from "./steam-account";

// How a site account's id is looked up among the linked accounts. Example
// ids only.

describe("The stored forms of an account's user id", () => {
	test("an id Better Auth made is looked up as text and as an ObjectId", () => {
		const id = "6b13da792e0301ee232711de";
		const forms = storedUserIds(id);
		expect(forms).toHaveLength(2);
		expect(forms[0]).toBe(id);
		expect(forms[1]).toBeInstanceOf(ObjectId);
		expect((forms[1] as ObjectId).toHexString()).toBe(id);
		// Upper case hex is the same id.
		expect((storedUserIds(id.toUpperCase())[1] as ObjectId).toHexString()).toBe(
			id
		);
	});

	test("an id that is not an ObjectId is looked up as it is, and only so", () => {
		for (const id of [
			"chat-merc-1",
			"",
			"6b13da792e0301ee232711d",
			"6b13da792e0301ee232711dez",
			"zzzzzzzzzzzzzzzzzzzzzzzz",
			"123456789012",
		]) {
			expect(storedUserIds(id)).toEqual([id]);
		}
	});
});
