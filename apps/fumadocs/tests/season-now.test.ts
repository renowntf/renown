/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { remark } from "remark";

import { DEFAULT_SEASON } from "../../../packages/game-data/src/season-config";
import { fillSeasonTokens, remarkSeason } from "../src/lib/remark-season";
import { longDate, SEASON_NOW, SEASON_TOKENS } from "../src/lib/season-now";
import { docFiles, readDoc } from "./docs-pages";

/*
 * The manual names the season from lib/season-now.ts. The one source of
 * truth is the season config the API serves (game-data DEFAULT_SEASON, R-23);
 * the docs image does not install game-data, so these tests hold the two
 * together and fail the moment they differ.
 */

const TOKEN = /%[a-z-]+%/g;
const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---/;
const HEADING = /^#{1,6}\s/;
const CODE_FENCE = /^```/;
const INLINE_CODE = /`[^`]*`/g;
const SENTENCE_END = /[.!?]\s|\n/;
/** Words that say a season is the one running today. */
const NOW_WORDS = /\b(in force|current|now|today|this season)\b/i;
/** A pass length in numbers: "the pass ... 100 levels". */
const PASS_LENGTH = /\bpass\b[^.]*\b\d+ levels\b/i;

describe("the season in the manual", () => {
	test("is the season config's own season", () => {
		const docs: Record<string, number | string | null> = { ...SEASON_NOW };
		expect(docs).toEqual({
			endDate: DEFAULT_SEASON.endDate,
			label: DEFAULT_SEASON.label,
			number: DEFAULT_SEASON.number,
			startDate: DEFAULT_SEASON.startDate,
		});
	});

	test("fills the page tokens", () => {
		expect(longDate("2026-12-01")).toBe("1 December 2026");
		expect(fillSeasonTokens("%season%, %season-dates%")).toBe(
			"Season 1 · Smissmas, 1 December 2026 to 15 January 2027"
		);
		expect(fillSeasonTokens("50%-off %unknown%")).toBe("50%-off %unknown%");
	});

	test("fills them in a page's text when the MDX is compiled", () => {
		const out = String(
			remark()
				.use(remarkSeason)
				.processSync("The pass of %season% has a free reward on every level.")
		);
		expect(out.trim()).toBe(
			"The pass of Season 1 · Smissmas has a free reward on every level."
		);
	});
});

describe("season tokens in the pages", () => {
	test("are all known tokens", () => {
		const unknown = docFiles.flatMap((file) =>
			[...readDoc(file).matchAll(TOKEN)]
				.map((match) => match[0])
				.filter((token) => !(token in SEASON_TOKENS))
				.map((token) => `${file}: ${token}`)
		);
		expect(unknown).toEqual([]);
	});

	test("sit in plain text only: not in the frontmatter, a heading or code", () => {
		const misplaced = docFiles.flatMap((file) => {
			const text = readDoc(file);
			const front = text.match(FRONTMATTER)?.[0] ?? "";
			const found: string[] = front.match(TOKEN)
				? [`${file}: frontmatter`]
				: [];
			let inFence = false;
			for (const line of text.slice(front.length).split("\n")) {
				if (CODE_FENCE.test(line.trim())) {
					inFence = !inFence;
					continue;
				}
				const inCode = (line.match(INLINE_CODE) ?? []).some((code) =>
					TOKEN.test(code)
				);
				TOKEN.lastIndex = 0;
				if ((inFence || HEADING.test(line) || inCode) && line.match(TOKEN)) {
					found.push(`${file}: ${line.trim()}`);
				}
			}
			return found;
		});
		expect(misplaced).toEqual([]);
	});

	test("are used where the season is named", () => {
		expect(readDoc("seasons.mdx")).toContain("%season%, from %season-dates%");
	});

	// The manual is built ahead of time and the season changes by itself, so a
	// token next to "in force" or "current" is wrong from the next season on.
	test("name the launch season, never the season in force", () => {
		const dated = docFiles.flatMap((file) =>
			readDoc(file)
				.split(SENTENCE_END)
				.filter((sentence) => sentence.match(TOKEN) && NOW_WORDS.test(sentence))
				.map((sentence) => `${file}: ${sentence.trim()}`)
		);
		expect(dated).toEqual([]);
	});

	// Admin sets the pass length on the live season and the manual is built
	// ahead of time, so no token or page gives it a number (S-13).
	test("give the pass no length", () => {
		expect(Object.keys(SEASON_TOKENS)).toEqual(["%season-dates%", "%season%"]);
		for (const file of ["progression.mdx", "season-pass.mdx", "seasons.mdx"]) {
			expect(readDoc(file)).not.toMatch(PASS_LENGTH);
		}
	});
});
