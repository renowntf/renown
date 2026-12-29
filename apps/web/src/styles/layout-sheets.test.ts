import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Every sheet the layout imports holds back the first paint of every page
// (renowntf/renown#322). A screen's own sheet is imported by the component
// that draws it, so only the pages with that screen wait for it.

const IMPORT = /^@?import "([^"]+\.css)";$/gm;

const read = (path: string) =>
	readFileSync(join(import.meta.dir, path), "utf8");

/** The stylesheets a file imports, by their path under styles. */
function importsOf(path: string): string[] {
	return [...read(path).matchAll(IMPORT)].map((found) =>
		(found[1] ?? "").replace(/^.*?styles\//, "").replace(/^\.\//, "")
	);
}

/** Each screen's sheet and the components that draw with it. */
const SCREEN_SHEETS: Readonly<Record<string, readonly string[]>> = {
	"birthday.css": ["portal/birthday-view"],
	"birthday/balloon.css": ["portal/records-player"],
	"birthday/play-notice.css": ["portal/birthday-notice"],
	"book.css": ["portal/collector-book"],
	"contracker.css": ["portal/contract-boards"],
	"debrief.css": [
		"portal/run-debrief",
		"portal/run-debrief-heads",
		"portal/run-debrief-wait",
	],
	"live.css": ["portal/live-screen"],
	"mann-co.css": ["portal/store-dialog", "portal/store-view"],
	"map-profile.css": ["portal/records-view"],
	"punch-card.css": ["portal/daily-duty", "punch-card"],
	"robots.css": [
		"portal/contracts-view-class-clears",
		"portal/contracts-view-robots",
		"portal/robot-dossier",
	],
	"robots/head.css": ["robot-head"],
	"robots/plates.css": ["portal/collector-book"],
	"showcase.css": ["showcase"],
	"stats-screen.css": ["portal/stats-leaderboards"],
	"timer.css": ["portal/records-view"],
	"trade.css": ["portal/items-view"],
	"unbox.css": ["unbox/unbox-reveal"],
};

/** Small parts of those screens that stand on other pages too. */
const SHARED_PARTS: Readonly<Record<string, string>> = {
	"book/service-medals.css": "book.css",
	"live/lamp.css": "live.css",
	"map-profile/link.css": "map-profile.css",
};

const layout = importsOf("../app/layout.tsx");

describe("the layout's stylesheets", () => {
	test("no page waits for the sheet of a screen it does not show", () => {
		expect(layout).toContain("shell.css");
		expect(layout.filter((sheet) => sheet in SCREEN_SHEETS)).toEqual([]);
	});

	test("no sheet of the layout takes in a part of a screen's own", () => {
		const parts = new Set(Object.keys(SCREEN_SHEETS).flatMap(importsOf));
		expect(parts.size).toBeGreaterThan(0);
		const taken = layout.flatMap((sheet) =>
			sheet.startsWith("../") ? [] : importsOf(sheet)
		);
		expect(taken.filter((part) => parts.has(part))).toEqual([]);
	});

	test("each screen's sheet comes with the components that draw it", () => {
		for (const [sheet, owners] of Object.entries(SCREEN_SHEETS)) {
			for (const owner of owners) {
				expect(importsOf(`../components/${owner}.tsx`)).toContain(sheet);
			}
		}
	});

	test("a part that stands on other pages stays with the layout, once", () => {
		for (const [part, screen] of Object.entries(SHARED_PARTS)) {
			expect(layout).toContain(part);
			expect(importsOf(screen)).not.toContain(part);
		}
	});

	test("the book's plates come after the book they lie on", () => {
		const sheets = importsOf("../components/portal/collector-book.tsx");
		expect(sheets.indexOf("robots/plates.css")).toBeGreaterThan(
			sheets.indexOf("book.css")
		);
	});
});
