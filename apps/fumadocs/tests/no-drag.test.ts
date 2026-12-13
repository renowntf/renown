/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/*
 * Nothing can be dragged off a page of the manual either, the same as on
 * renown.tf. The words stay selectable here, since a manual is read and its
 * console commands are copied. The docs image does not install the site's
 * packages, so the manual keeps its own copy of the blocker; these tests hold
 * the copy to the site's and check that every page loads it.
 */

const DOCS = join(import.meta.dir, "../src");
const WEB = join(import.meta.dir, "../../web/src");

const EVERY_ELEMENT = /^\*\s*\{[^}]*-webkit-user-drag:\s*none;/m;

describe("no dragging in the manual", () => {
	test("components/no-drag.tsx is the site's own", () => {
		expect(readFileSync(join(DOCS, "components/no-drag.tsx"), "utf8")).toBe(
			readFileSync(join(WEB, "components/no-drag.tsx"), "utf8")
		);
	});

	test("the page shell loads the blocker on every page", () => {
		expect(readFileSync(join(DOCS, "app/layout.tsx"), "utf8")).toContain(
			"<NoDrag />"
		);
	});

	test("the stylesheet turns dragging off for every element", () => {
		expect(readFileSync(join(DOCS, "styles/page-base.css"), "utf8")).toMatch(
			EVERY_ELEMENT
		);
	});
});
