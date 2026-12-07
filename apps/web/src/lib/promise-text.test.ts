import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// The audit of 7 Dec 2026: nothing on the site promises what is not there,
// and the season is named only from its config (R-23). Each text below was
// removed; this test fails if one comes back anywhere in the web source
// (tests aside).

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
	{ item: "R-23", text: /Season 0 · The Foundry/ },
	{ item: "R-23", text: /Season 0: The Foundry/ },
	{ item: "R-23", text: /Enlist for (Renown )?Season 0/ },
	{ item: "R-23", text: /Sign up for Season 0/ },
	{ item: "R-23", text: /fifty level/i },
	{ item: "R-23 admin", text: /Season 0 (configuration|is seeded)/ },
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
	path: path.slice(ROOT.length + 1),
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
