import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// On a phone the purse (ducks and shards, phone.css) floats over the lobby's
// scene. An open order sheet or an open "Today" covers the scene, and the
// purse would sit on top of their first card and its button.

const css = readFileSync(
	join(import.meta.dir, "../../styles/lobby-dock.css"),
	"utf8"
);
const PHONE = "@media (max-width: 760px)";
const HIDE_RULE = /([^{}]*\.rn-purse)\s*\{\s*display:\s*none;/;
const COMMENT = /\/\*[\s\S]*?\*\//g;

/** The selectors of the phone rule that hides the purse. */
function hidingSelectors(): string[] {
	const phone = css.slice(css.indexOf(PHONE));
	const rule = phone.match(HIDE_RULE);
	return (rule?.[1] ?? "")
		.replace(COMMENT, "")
		.split(",")
		.map((selector) => selector.trim())
		.filter(Boolean);
}

describe("the purse on a phone lobby", () => {
	test("the hiding rule sits in the phone styles", () => {
		expect(css.indexOf(PHONE)).toBeGreaterThanOrEqual(0);
		expect(hidingSelectors().length).toBeGreaterThan(0);
	});

	test("hides while the order sheet is open", () => {
		expect(hidingSelectors()).toContain(
			'.rn-app:has(.lb[data-sheet="true"]) .rn-purse'
		);
	});

	test("steps down under the community goal's strip", () => {
		const phone = readFileSync(
			join(import.meta.dir, "../../styles/phone.css"),
			"utf8"
		).replace(COMMENT, "");
		// The strip's height and gap in lobby-today.css, which Today steps by.
		const today = readFileSync(
			join(import.meta.dir, "../../styles/lobby-today.css"),
			"utf8"
		);
		expect(today).toContain("--gc-strip-h: 44px;");
		expect(today).toContain("var(--gc-strip-h) + 6px");
		expect(phone).toContain(
			'.rn-app[data-screen="lobby"]:has(.gc--strip) .rn-purse {\n\t\ttranslate: 0 calc(44px + 6px);'
		);
	});

	test('hides while "Today" is open over the lobby', () => {
		expect(hidingSelectors()).toContain(
			'.rn-app:has(.lb[data-orders="true"]) .rn-purse'
		);
	});
});
