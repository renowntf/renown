import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Where the trading post has a field to type in: its box's class. */
const FIELDS = [".td-chat", ".td-note", ".tp-find", ".tp-sheet"];

// A phone zooms in on a field with smaller words, and stays zoomed in.
test("every field of the trading post has 16px words on a phone", () => {
	const styles = readFileSync(join(import.meta.dir, "narrow.css"), "utf8");
	const phone = styles.slice(styles.indexOf("@media (max-width: 760px)"));
	const rule = [...phone.matchAll(/([^{}]*)\{([^{}]*)\}/g)].find(([, , body]) =>
		body?.includes("font-size: 16px")
	);
	for (const field of FIELDS) {
		expect(rule?.[1]).toContain(`${field} .rn-input`);
	}
	const bars = readFileSync(join(import.meta.dir, "counter.css"), "utf8");
	expect(bars).toMatch(/\.td-bars \.rn-input \{[^}]*font-size: 16px;/);
});

// "15 Australium bars and 3 items" lay over "You give" and "You get".
test("the count of a tray has a row of its own under the name", () => {
	const counter = readFileSync(join(import.meta.dir, "counter.css"), "utf8");
	expect(counter).toMatch(/\.td-tray > header \{[^}]*flex-wrap: wrap;/);
	expect(counter).toMatch(/\.td-tray__count \{\s*flex: 1 1 100%;/);
});

// Equal quarters of a phone are too narrow for "Collector's".
test("four Items tabs share a phone's width by their words", () => {
	const book = readFileSync(
		join(import.meta.dir, "../book/narrow.css"),
		"utf8"
	);
	expect(book).toMatch(
		/\.it-switch:has\(> button:nth-of-type\(4\)\) \{\s*grid-auto-columns: auto;/
	);
});
