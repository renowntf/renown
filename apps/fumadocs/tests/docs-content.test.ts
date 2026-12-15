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
	// D-06, D-07: private or dead repositories. AttackOnTeufort/AOT is public
	// (the AOT plugin Renown runs), so the guide may link it.
	{
		rule: "private or dead repository",
		words: /renown-ci|renown-archive|Renown repository/i,
	},
	// Trading is not live (R-04), so it has no page and no promise.
	{ rule: "trading", words: /\btrad(e|es|ing)\b/i },
	// The data gate (blitz row 14): an empty board, standing or profile is
	// left out on renown.tf, so the guide quotes none of the old empty notes.
	{
		rule: "empty-board note the site no longer shows",
		words:
			/No timed runs yet|Not ranked yet|No class levels on record yet|both "None" while/i,
	},
];

// R-23 as the CEO decided it on 8 Dec 2026: the season in force is the only
// season number, with its pass length from the season config. "Season 0" is
// said on renown.tf/season-0 alone, never in the manual.
const OLD_SEASON = /\bSeason 0\b/i;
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

	test("never names Season 0", () => {
		const found = pageLines()
			.filter(({ line }) => OLD_SEASON.test(line))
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
