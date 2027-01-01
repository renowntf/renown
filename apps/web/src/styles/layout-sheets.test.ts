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
	"chat-panel.css": [
		"admin/admin-rotations",
		"admin/admin-staff",
		"chat/chat-panel",
	],
	"contracker.css": ["portal/contract-boards"],
	"debrief.css": [
		"portal/run-debrief",
		"portal/run-debrief-heads",
		"portal/run-debrief-wait",
	],
	"download-button.css": ["download-button"],
	"live.css": ["portal/live-screen"],
	"mann-co.css": ["portal/store-dialog", "portal/store-view"],
	"map-profile.css": ["portal/records-view"],
	"mode-plan.css": ["portal/mode-help-body"],
	"punch-card.css": ["portal/daily-duty", "punch-card"],
	"punch-card/notice.css": ["portal/duty-notice"],
	"purchase.css": ["purchase/receipt-slip"],
	"robots.css": [
		"portal/contracts-view-class-clears",
		"portal/contracts-view-robots",
		"portal/robot-dossier",
	],
	"robots/head.css": ["robot-head"],
	"robots/plates.css": ["portal/collector-book"],
	"share.css": ["download-button", "share-bar"],
	"shell/queue-bar.css": ["shell/queue-status-bar"],
	"showcase.css": ["showcase"],
	"stats-screen.css": ["portal/stats-leaderboards"],
	"taunt-shop.css": ["lobby/taunt-shop"],
	"timer.css": ["portal/records-view"],
	"trade.css": ["portal/items-view"],
	"unbox.css": ["unbox/unbox-reveal"],
};

/** Small parts of those screens that stand on other pages too. */
const SHARED_PARTS: Readonly<Record<string, string>> = {
	"book/service-medals.css": "book.css",
	"live/lamp.css": "live.css",
	"map-profile/link.css": "map-profile.css",
	"purchase/shared-names.css": "purchase.css",
};

/** Files the lobby, the frame or a screen draws with at once, and the module
 * of a part each opens on demand: brought in with import(), never at the top,
 * or the first view waits for that part's code and sheet again. */
const ON_DEMAND: Readonly<Record<string, string>> = {
	"chat/chat-dock.tsx": "./chat-panel",
	"community/community-boss-health.tsx": "./community-view",
	"lobby/lobby-orders.tsx": "../portal/daily-duty",
	"lobby/lobby-view.tsx": "./taunt-shop",
	"portal/contracts-view.tsx": "../community/community-goal-board",
	"portal/live-screen.tsx": "./live-board",
	"portal/mode-help.tsx": "./mode-help-body",
	"renown-portal.tsx": "./shell/queue-status-bar",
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

	test("the first view does not take in a part that opens on demand", () => {
		for (const [file, part] of Object.entries(ON_DEMAND)) {
			expect(read(`../components/${file}`)).not.toContain(`from "${part}"`);
		}
	});

	test("Contracts opens without the code of the tabs behind the first", () => {
		const view = read("../components/portal/contracts-view.tsx");
		for (const part of [
			"./charge-mastery",
			"./class-mastery",
			"./contracts-view-mastery",
			"./contracts-view-missions",
			"./daily-duty",
			"./weapon-mastery",
		]) {
			expect(view).not.toContain(`from "${part}"`);
		}
	});

	test("the download button's look comes after the share button's", () => {
		const sheets = importsOf("../components/download-button.tsx");
		expect(sheets.indexOf("download-button.css")).toBeGreaterThan(
			sheets.indexOf("share.css")
		);
	});

	test("the book's plates come after the book they lie on", () => {
		const sheets = importsOf("../components/portal/collector-book.tsx");
		expect(sheets.indexOf("robots/plates.css")).toBeGreaterThan(
			sheets.indexOf("book.css")
		);
	});
});
