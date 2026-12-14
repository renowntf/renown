import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The owner's rule (12 Dec 2026): on a phone every drawer or bottom sheet is
// at most half the screen tall, and what does not fit scrolls inside it. The
// limit is one token (base/tokens.css); each phone sheet must use it, so a
// sheet that grows back to page height fails here.

const read = (path: string) =>
	readFileSync(join(import.meta.dir, path), "utf8");
const PHONE = "@media (max-width: 760px)";
const COMMENT = /\/\*[\s\S]*?\*\//g;
const ESCAPE = /[.*+?^${}()|[\]\\]/g;
const TOKEN = /--rn-sheet-max:\s*50dvh;/;
const MORE_SHEET = /\.rn-secbar__sheet\s*\{([^}]*)\}/;
const MORE_MAX = /max-height:\s*var\(--rn-sheet-max\)/;
const CONTAIN = /overscroll-behavior:\s*contain/;

/** The declarations of each rule for `selector` from the first phone query
 * on, joined. */
function phoneRules(file: string, selector: string): string {
	const css = read(file).replace(COMMENT, "");
	const phone = css.slice(css.indexOf(PHONE));
	const escaped = selector.replace(ESCAPE, "\\$&");
	const rules = phone.matchAll(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, "g"));
	return [...rules].map((rule) => rule[1]).join(";");
}

const SHEETS: [file: string, selector: string, property: string][] = [
	["notifications-list.css", ".nt-sheet", "max-height"],
	["robots/bounties.css", ".rb-file", "height"],
	["showcase.css", ".sc-picker", "height"],
	[
		"lobby-dock.css",
		'.lb[data-sheet="true"] .pl-sheet.is-compact',
		"max-height",
	],
	["lobby-today.css", ".lb-orders", "max-height"],
	["lobby-taunts.css", ".lb-shop", "max-height"],
	["chat/panel.css", ".ch-panel", "height"],
	["mode-help.css", ".mh-card", "max-height"],
	["live-scoreboard.css", ".lsb", "max-height"],
];

describe("drawers and bottom sheets on a phone", () => {
	test("the limit is half the screen", () => {
		expect(read("base/tokens.css")).toMatch(TOKEN);
	});

	for (const [file, selector, property] of SHEETS) {
		test(`${selector} (${file}) stays within it`, () => {
			const rule = phoneRules(file, selector);
			expect(rule).toMatch(
				new RegExp(`(^|;|\\s)${property}:[^;]*var\\(--rn-sheet-max\\)`)
			);
		});
	}

	test("the More sheet over the section bar stays within it", () => {
		const css = read("section-tab-bar.css").replace(COMMENT, "");
		const rule = css.match(MORE_SHEET)?.[1] ?? "";
		expect(rule).toMatch(MORE_MAX);
		expect(rule).toMatch(CONTAIN);
	});
});
