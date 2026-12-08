import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import ts from "typescript";

import { SEASON_UPDATE_TITLE } from "../components/season-0/season-update";

// The audit of 7 Dec 2026: nothing on the site promises what is not there.
// Each text below was removed; this test fails if one comes back anywhere in
// the web source (tests aside). R-23 as the CEO decided it on 8 Dec 2026:
// the running season is the only season number on the site, and the launch
// update is "The Renown Major Update: The Foundry". "Season 0" is shown only
// on the update page itself (/season-0), never as the update's title.

const ROOT = join(import.meta.dir, "..");
const SOURCE = /\.(ts|tsx)$/;
const TEST = /\.test\.tsx?$/;

const REMOVED: readonly { item: string; text: RegExp }[] = [
	{ item: "R-09", text: /servers are not open yet/i },
	{ item: "R-09", text: /servers open later/i },
	{ item: "R-09", text: /servers are not up yet/i },
	{ item: "R-09", text: /before day one/i },
	{ item: "R-09", text: /Play the day the servers open/ },
	{ item: "R-09 Enlist", text: /first servers go up/ },
	{ item: "R-07 Enlist", text: /This account has no Steam yet/ },
	{ item: "R-08 notes", text: /season contracts, each paying/ },
	{ item: "R-08 notes", text: /extend Upgrade\s+Station limits/ },
	{ item: "R-08 notes", text: /one spell equipped at a time/ },
	{ item: "R-08 notes", text: /Stars become ducks/ },
	{ item: "R-08 notes", text: /Steam friends, up to six/ },
	{ item: "R-08 notes", text: /titles, hats and effects/ },
	{ item: "Store", text: /Paints, hats, titles/ },
	{ item: "AOT host", text: /Bring the tour home/ },
	{ item: "AOT host", text: /Can I host it myself/ },
	{ item: "AOT host", text: /HOST_FILES|HOST_SETTINGS|aot-host/ },
	// The update's title is never a season, not even on its own page.
	{ item: "R-23", text: /Season 0 · The Foundry/ },
	{ item: "R-23", text: /Season 0: The Foundry/ },
	// Enlisting is for the running season, on every page.
	{ item: "R-23", text: /Enlist for (Renown )?Season 0/ },
	{ item: "R-23", text: /fifty level/i },
	{ item: "R-04", text: /Opens later in Season/i },
	{ item: "R-04", text: /The counter is still being built/ },
	{ item: "R-05", text: /Birthdays are not open yet/i },
	{ item: "R-03", text: /Not in the Catalog yet/ },
	{
		item: "R-06",
		text: /This chapter is printed when its items reach the game/,
	},
	{ item: "R-06", text: /"At the printer"/ },
	{ item: "R-08", text: /Coming later in Season/i },
	{ item: "R-08", text: /Comes with the first servers/i },
	{ item: "R-08", text: /Collect and trade/ },
	{ item: "R-13", text: /This board is not open yet/ },
	{ item: "R-03", text: /Coming to the Mann Co\. Catalog\. You can try it on/ },
	{ item: "R-03", text: /<span>Soon<\/span>/ },
	{ item: "R-03 Backgrounds", text: /Coming to the Mann Co\. Catalog/ },
	{ item: "R-03 Backgrounds", text: /"A season pass reward"/ },
	{ item: "R-06 Book", text: /do not add Collector points yet/ },
];

function sourceFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) {
			return sourceFiles(path);
		}
		return SOURCE.test(name) && !TEST.test(name) ? [path] : [];
	});
}

const FILES = sourceFiles(ROOT).map((path) => ({
	path: relative(ROOT, path).split(sep).join("/"),
	text: readFileSync(path, "utf8"),
}));

describe("removed promise texts stay removed", () => {
	for (const { item, text } of REMOVED) {
		test(`${item}: ${text.source}`, () => {
			expect(
				FILES.filter((file) => text.test(file.text)).map((file) => file.path)
			).toEqual([]);
		});
	}
});

/** The update page and its own parts: the only places that show "Season 0". */
const SEASON_ZERO_HOMES = ["app/season-0/", "components/season-0/"];
const SEASON_ZERO = /\bSeason\s+0\b/i;

/**
 * What a file can put on screen: string literals, the fixed parts of
 * template literals and JSX text, each with its line. Comments are left out.
 * Each use of SEASON_UPDATE.season counts as its words, "Season 0".
 */
function shownTexts(
	path: string,
	text: string
): { line: number; words: string }[] {
	const file = ts.createSourceFile(
		path,
		text,
		ts.ScriptTarget.Latest,
		false,
		path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
	);
	const shown: { line: number; words: string }[] = [];
	const at = (node: ts.Node, words: string) => {
		const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
		shown.push({ line: line + 1, words });
	};
	const visit = (node: ts.Node) => {
		if (
			ts.isStringLiteralLike(node) ||
			ts.isTemplateHead(node) ||
			ts.isTemplateMiddle(node) ||
			ts.isTemplateTail(node) ||
			ts.isJsxText(node)
		) {
			at(node, node.text);
		} else if (
			ts.isPropertyAccessExpression(node) &&
			ts.isIdentifier(node.expression) &&
			node.expression.text === "SEASON_UPDATE" &&
			node.name.text === "season"
		) {
			at(node, "Season 0 (SEASON_UPDATE.season)");
		}
		ts.forEachChild(node, visit);
	};
	visit(file);
	return shown;
}

describe("R-23: one season number outside the update page", () => {
	test('"Season 0" is shown only on /season-0 and its own parts', () => {
		const outside = FILES.filter(
			(file) => !SEASON_ZERO_HOMES.some((home) => file.path.startsWith(home))
		);
		expect(
			outside.flatMap((file) =>
				shownTexts(file.path, file.text)
					.filter(({ words }) => SEASON_ZERO.test(words))
					.map(({ line, words }) => `${file.path}:${line}: ${words.trim()}`)
			)
		).toEqual([]);
	});

	test("the update's full name is The Renown Major Update: The Foundry", () => {
		expect(SEASON_UPDATE_TITLE).toBe("The Renown Major Update: The Foundry");
	});
});
