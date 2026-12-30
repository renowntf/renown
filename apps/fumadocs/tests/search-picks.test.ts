/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { leavesFor, pressesButton } from "../src/lib/search-picks";

const HERE = "https://docs.renown.tf/docs/contracts";

describe("a pick in the docs search", () => {
	test("another page or a heading leaves the address on show", () => {
		expect(leavesFor({ type: "page", url: "/docs/birthdays" }, HERE)).toBe(
			true
		);
		expect(
			leavesFor({ type: "heading", url: "/docs/contracts#daily" }, HERE)
		).toBe(true);
	});

	test("the page on show, another tab and an action stay", () => {
		expect(leavesFor({ type: "page", url: "/docs/contracts" }, HERE)).toBe(
			false
		);
		expect(
			leavesFor(
				{ external: true, type: "page", url: "https://renown.tf/" },
				HERE
			)
		).toBe(false);
		expect(leavesFor({ type: "action" }, HERE)).toBe(false);
	});
});

describe("Enter in the docs search", () => {
	const on = (found: string) => ({
		closest: (selector: string) =>
			selector.split(", ").includes(found) ? {} : null,
	});

	test("on a button it presses that button", () => {
		expect(pressesButton({ key: "Enter", target: on("button") })).toBe(true);
	});

	test("in the box it opens the marked hit, as before", () => {
		expect(pressesButton({ key: "Enter", target: on("input") })).toBe(false);
	});

	test("the arrow keys still move the mark", () => {
		expect(pressesButton({ key: "ArrowDown", target: on("button") })).toBe(
			false
		);
	});
});
