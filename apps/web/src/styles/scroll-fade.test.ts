import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
	FADE_X,
	FADE_Y,
	fadeEdges,
	SCROLL_FADE_AREAS,
	type ScrollBox,
	UNFADED,
} from "../lib/scroll-fade";

// The owner's ask (renowntf/renown#314): every scroll area fades softly on
// the side with more to see, and only there; an area with nothing to scroll
// gets no fade. The look is shared with titan.tf and Update Night.

const COMMENT = /\/\*[\s\S]*?\*\//g;
const RULE = /([^{}]+)\{([^{}]*)\}/g;
const SCROLLS =
	/(?:^|[;\s])overflow(?:-x|-y|-inline|-block)?\s*:[^;]*\b(?:auto|scroll)\b/;

const read = (path: string) =>
	readFileSync(join(import.meta.dir, path), "utf8");

/** Every stylesheet of the site, by its path under styles. */
function sheets(dir = ""): string[] {
	return readdirSync(join(import.meta.dir, dir), { withFileTypes: true })
		.flatMap((entry) => {
			const path = dir ? `${dir}/${entry.name}` : entry.name;
			if (entry.isDirectory()) {
				return sheets(path);
			}
			return path.endsWith(".css") ? [path] : [];
		})
		.sort();
}

/** The selector of every rule that makes something scroll. */
function scrollRules(): { file: string; selector: string }[] {
	return sheets().flatMap((file) =>
		[...read(file).replace(COMMENT, "").matchAll(RULE)]
			.filter((rule) => SCROLLS.test(rule[2] ?? ""))
			.map((rule) => ({
				file,
				selector: (rule[1] ?? "").trim().replace(/\s+/g, " "),
			}))
	);
}

const box = (over: Partial<ScrollBox>): ScrollBox => ({
	canX: false,
	canY: true,
	clientHeight: 400,
	clientWidth: 300,
	rtl: false,
	scrollHeight: 1000,
	scrollLeft: 0,
	scrollTop: 0,
	scrollWidth: 300,
	...over,
});

describe("scroll fade", () => {
	test("an area with nothing to scroll gets no fade", () => {
		expect(fadeEdges(box({ scrollHeight: 400 }))).toBeNull();
		expect(fadeEdges(box({ scrollHeight: 401 }))).toBeNull();
		// Content past the edge of an area that does not scroll that way.
		expect(fadeEdges(box({ canY: false }))).toBeNull();
	});

	test("at the top only the bottom fades", () => {
		expect(fadeEdges(box({}))).toEqual({
			bottom: FADE_Y,
			left: 0,
			right: 0,
			top: 0,
		});
	});

	test("in the middle both ends fade, at the end only the top", () => {
		expect(fadeEdges(box({ scrollTop: 300 }))).toMatchObject({
			bottom: FADE_Y,
			top: FADE_Y,
		});
		expect(fadeEdges(box({ scrollTop: 600 }))).toMatchObject({
			bottom: 0,
			top: FADE_Y,
		});
		// Zoom leaves a part of a pixel: that is still the end.
		expect(fadeEdges(box({ scrollTop: 599.5 }))?.bottom).toBe(0);
	});

	test("a row fades 32px on the side with more, left to right", () => {
		const row = { canX: true, canY: false, scrollWidth: 900 };
		expect(fadeEdges(box(row))).toEqual({
			bottom: 0,
			left: 0,
			right: FADE_X,
			top: 0,
		});
		expect(fadeEdges(box({ ...row, scrollLeft: 600 }))).toMatchObject({
			left: FADE_X,
			right: 0,
		});
	});

	test("right to left starts at the right", () => {
		const row = { canX: true, canY: false, rtl: true, scrollWidth: 900 };
		expect(fadeEdges(box(row))).toMatchObject({ left: FADE_X, right: 0 });
		expect(fadeEdges(box({ ...row, scrollLeft: -600 }))).toMatchObject({
			left: 0,
			right: FADE_X,
		});
	});

	test("a small area's fade is at most a fifth of it", () => {
		const row = box({ canX: true, canY: false, clientWidth: 100 });
		expect(fadeEdges({ ...row, scrollWidth: 400 })?.right).toBe(20);
		const short = box({ clientHeight: 60, scrollHeight: 200 });
		expect(fadeEdges(short)?.bottom).toBe(12);
	});

	test("every scroll area in the sheets fades, or is left sharp on purpose", () => {
		const known = new Set<string>([...SCROLL_FADE_AREAS, ...UNFADED]);
		const missing = scrollRules()
			.filter((rule) => !known.has(rule.selector))
			.map((rule) => `${rule.file}: ${rule.selector}`);
		expect(missing).toEqual([]);
	});

	test("the look: a mask that animates in, and none with reduced motion", () => {
		const css = read("base/scroll-fade.css").replace(COMMENT, "");
		for (const edge of ["top", "bottom", "left", "right"]) {
			expect(css).toMatch(
				new RegExp(
					`@property --fade-${edge} \\{\\s*syntax: "<length>";\\s*inherits: false;\\s*initial-value: 0px;`
				)
			);
			expect(css).toContain(`--fade-${edge} 150ms ease-out`);
		}
		expect(css).toContain("mask-composite: add, add, intersect, add;");
		expect(css).toMatch(
			/prefers-reduced-motion: reduce\)\s*\{\s*\[data-fade\]\s*\{\s*transition: none;/
		);
		expect(read("../index.css")).toContain(
			'@import "./styles/base/scroll-fade.css";'
		);
	});

	test("the old one-off fades are gone", () => {
		const left = sheets().filter((file) => read(file).includes("data-more"));
		expect(left).toEqual([]);
	});
});
