import { describe, expect, test } from "bun:test";
import { join } from "node:path";

import { type ScannedFile, scanFiles, shownHits } from "./shown-texts";

// Renown Plus is not on sale, so nothing that ships names it (CEO, 8 Dec
// 2026, row 22 of the placeholder list), and no page promises what is not
// there ("Coming soon", "not on sale"). The one switch that brings Plus back
// is the season config's premiumColumn (game-data season-pass.ts); only the
// pass cells and words it shows may name Plus, and those show nothing while
// it is hidden (season-pass-sheet.test.tsx proves both sides of the switch).

const REPO = join(import.meta.dir, "..", "..", "..", "..");
const CODE = /\.(ts|tsx)$/;
const PROMISE = /not on sale|coming soon/i;
const PLUS = /Renown Plus/i;

/** What the site, the API, the docs, the emails, the bot and the plugin ship. */
const SHIPPED: readonly { files: ScannedFile[]; where: string }[] = [
	{
		files: scanFiles(join(REPO, "apps/web/src"), /\.(ts|tsx|css)$/),
		where: "web",
	},
	{
		files: scanFiles(join(REPO, "apps/fumadocs/content"), /\.(mdx|md|json)$/),
		where: "docs content",
	},
	{
		files: scanFiles(join(REPO, "apps/fumadocs/src"), CODE),
		where: "docs app",
	},
	// API answers (errors and notes) reach the pages as they are.
	{ files: scanFiles(join(REPO, "apps/server/src"), CODE), where: "api" },
	{
		files: scanFiles(join(REPO, "packages/emails/src"), CODE),
		where: "emails",
	},
	{
		files: scanFiles(join(REPO, "packages/game-data/src"), CODE),
		where: "game data",
	},
	{ files: scanFiles(join(REPO, "apps/discord/src"), CODE), where: "bot" },
	{
		files: scanFiles(
			join(REPO, "game/tf/addons/sourcemod"),
			/\.(sp|inc|txt|cfg)$/
		),
		where: "plugin",
	},
];

/** The web files the premiumColumn switch shows, and nothing else. */
const BEHIND_THE_SWITCH = [
	"components/portal/season-pass-detail.tsx",
	"components/portal/season-pass-track.tsx",
	"components/portal/season-pass-words.ts",
];

const hitsIn = (where: string, pattern: RegExp) =>
	shownHits(SHIPPED.find((part) => part.where === where)?.files ?? [], pattern);

describe("no promise of what is not on sale", () => {
	for (const { files, where } of SHIPPED) {
		test(`${where}: no "not on sale" and no "Coming soon"`, () => {
			expect(files.length).toBeGreaterThan(0);
			expect(shownHits(files, PROMISE)).toEqual([]);
		});
	}
});

describe("Renown Plus is named only behind its switch", () => {
	for (const { files, where } of SHIPPED.filter(
		(part) => part.where !== "web"
	)) {
		test(`${where}: never`, () => {
			expect(shownHits(files, PLUS)).toEqual([]);
		});
	}

	test("web: only the pass cells and words the switch shows", () => {
		const files = new Set(hitsIn("web", PLUS).map((hit) => hit.split(":")[0]));
		expect([...files].sort()).toEqual(BEHIND_THE_SWITCH);
	});
});
