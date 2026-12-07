/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { pageLines } from "./docs-pages";

/*
 * docs.renown.tf is the player guide only (audit 7 Dec 2026, D-01 to D-07).
 * A published page describes what a player can do today: no promises, no
 * drafts, no developer notes, no API reference and no private repositories.
 * Developer notes live in docs/internal at the repo root, which the site
 * does not build.
 */

const BANNED: readonly { rule: string; words: RegExp }[] = [
	// D-01: the Alchemy card said "coming soon" while renown.tf runs the banner.
	{ rule: "Alchemy hosting card", words: /alchemy hosting/i },
	// D-03: a feature that is not built is not documented.
	{
		rule: "promise of something not live",
		words:
			/coming soon|coming later|not built|\bnot open yet\b|opens? later|\broadmap\b|\bTBD\b|\bplanned\b|not sent yet|until the day is known|\bfor now\b/i,
	},
	// D-02: drafts for the owner and Engineering.
	{
		rule: "draft or proposal",
		words: /\bproposals?\b|\bproposed\b|open questions|business model/i,
	},
	// D-04: developer notes.
	{ rule: "developer note", words: /MOCK_|dev-mock|\bEngineering\b/ },
	// D-05: there is no API reference on the docs site.
	{ rule: "API reference claim", words: /\/docs\/api/i },
	// D-06, D-07: private or dead repositories.
	{
		rule: "private or dead repository",
		words: /AttackOnTeufort|github\.com\/[^)\s]*\/AOT\b|Renown repository/i,
	},
	// Trading is not live (R-04), so it has no page and no promise.
	{ rule: "trading", words: /\btrad(e|es|ing)\b/i },
];

// The season in force is Season 1 with a pass of 100 levels (R-23). Season 0
// is named only as the preseason it was.
const OLD_SEASON = /\bSeason 0\b/;
const PRESEASON = /\bpreseason\b/i;
const OLD_PASS_LENGTH = /\bfifty levels\b|\b50 levels\b/i;

describe("every published page", () => {
	for (const { rule, words } of BANNED) {
		test(`has no ${rule}`, () => {
			const found = pageLines()
				.filter(({ line }) => words.test(line))
				.map(({ file, line }) => `${file}: ${line}`);
			expect(found).toEqual([]);
		});
	}

	test("names Season 0 only as the preseason, never as the season in force", () => {
		const found = pageLines()
			.filter(({ line }) => OLD_SEASON.test(line) && !PRESEASON.test(line))
			.map(({ file, line }) => `${file}: ${line}`);
		expect(found).toEqual([]);
	});

	test("never gives the pass the old length of fifty levels", () => {
		const found = pageLines()
			.filter(({ line }) => OLD_PASS_LENGTH.test(line))
			.map(({ file, line }) => `${file}: ${line}`);
		expect(found).toEqual([]);
	});
});
