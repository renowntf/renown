/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { hashEntryState } from "../src/lib/hash-entry";

const PAGE = { __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: { tree: ["docs"] } };

describe("the entry of a jump to a heading", () => {
	test("gets the page's state, so Back shows that page again", () => {
		expect(hashEntryState(null, PAGE)).toEqual(PAGE);
	});

	test("does not take over the mark of an open drawer", () => {
		expect(hashEntryState(null, { ...PAGE, rnDrawers: ["toc"] })).toEqual(PAGE);
	});

	test("an entry the router made stays as it is", () => {
		expect(hashEntryState({ __NA: true }, PAGE)).toBeNull();
	});

	test("without a state of the router there is nothing to give", () => {
		expect(hashEntryState(null, null)).toBeNull();
		expect(hashEntryState(null, { other: 1 })).toBeNull();
	});
});
