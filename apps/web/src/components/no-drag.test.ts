/// <reference types="bun" />

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";

import { cancelDrag, dragAllowed } from "./no-drag";

// Nothing on the site can be dragged off the page (owner, 13 Dec 2026): one
// rule for every element, old or new. These tests fail when a screen brings
// dragging back.

const SRC = join(import.meta.dir, "..");

function files(pattern: string): string[] {
	return [...new Glob(pattern).scanSync({ cwd: SRC })].map((file) =>
		file.replaceAll("\\", "/")
	);
}

function read(file: string): string {
	return readFileSync(join(SRC, file), "utf8");
}

/** A stand-in for an element: `inside` says whether a drag handle holds it. */
function element(inside: boolean) {
	return { closest: () => (inside ? {} : null) };
}

function dragOn(target: unknown): boolean {
	let cancelled = false;
	cancelDrag({
		preventDefault: () => {
			cancelled = true;
		},
		target,
	});
	return cancelled;
}

const USER_DRAG = /-webkit-user-drag:\s*([a-z]+)/g;
const DRAGGABLE = /\bdraggable(?:=(\{[^}]*\}|"[^"]*"))?/g;
const EVERY_ELEMENT = /^\*\s*\{[^}]*-webkit-user-drag:\s*none;/m;

describe("no dragging anywhere", () => {
	test("a drag is cancelled wherever it starts", () => {
		expect(dragOn(element(false))).toBe(true);
		// Selected words: the drag starts on a text node inside an element.
		expect(dragOn({ parentElement: element(false) })).toBe(true);
		expect(dragOn(null)).toBe(true);
		expect(dragOn({})).toBe(true);
	});

	test("only a handle marked data-drag lets one through", () => {
		expect(dragAllowed(element(true))).toBe(true);
		expect(dragOn(element(true))).toBe(false);
		expect(dragOn({ parentElement: element(true) })).toBe(false);
	});

	test("the page shell loads the blocker on every page", () => {
		expect(read("app/layout.tsx")).toContain("<NoDrag />");
	});

	test("the reset turns dragging off for every element", () => {
		expect(read("styles/base/reset.css")).toMatch(EVERY_ELEMENT);
	});

	test("no stylesheet turns dragging back on", () => {
		const back: string[] = [];
		for (const file of files("**/*.css")) {
			for (const match of read(file).matchAll(USER_DRAG)) {
				// The reset's own data-drag handle is the one way back in.
				if (match[1] !== "none" && file !== "styles/base/reset.css") {
					back.push(`${file}: ${match[0]}`);
				}
			}
		}
		expect(back).toEqual([]);
	});

	test("no screen marks an element draggable", () => {
		const marked: string[] = [];
		for (const file of files("**/*.tsx")) {
			if (file.includes(".test.")) {
				continue;
			}
			for (const match of read(file).matchAll(DRAGGABLE)) {
				if (match[1] !== "{false}" && match[1] !== '"false"') {
					marked.push(`${file}: ${match[0]}`);
				}
			}
		}
		expect(marked).toEqual([]);
	});
});
