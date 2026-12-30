import { describe, expect, test } from "bun:test";

import { guide } from "./guide";
import { guideReply, isForStaff } from "./guide-answer";
import { anchorOf, readGuidePage } from "./guide-pages";
import { GuideSearch } from "./guide-search";

// The guide's search (guide-search.ts): it quotes a page that fits, and says
// nothing when none does. First on example pages, then on the real guide.

const PAGE = `---
title: Tea breaks
description: How a tea break works.
---

<PageHero art="/assets/x.webp" line="Not a word of the guide" facts={[["Kettle", "Hidden"]]} />

<InShort>
- **Sit down.** Every merc gets [a cup](/docs/cups) of \`Earl Grey\`.
</InShort>

## Kettle rules

<Flow
  steps={[
    ["Boil", "Three minutes on the stove."],
    ["Pour", "Into the pot."],
  ]}
/>

| Leaf | Minutes | Price |
| --- | --- | --- |
| Oolong | 4 | 3 bars |

<PicCard title="Biscuit">
Only a caption.
</PicCard>

\`\`\`
never quoted
\`\`\`

## Kettle rules

Season %season% has its own mug.

<Accordion title="Every biscuit">

- Shortbread: at most 12 a day.

</Accordion>
`;

const sections = readGuidePage("tea", PAGE, { "%season%": "One" });

describe("The guide's pages as plain words", () => {
	test("sections with their headings, anchors and lines", () => {
		expect(sections).toEqual([
			{
				heading: null,
				lines: [
					"How a tea break works.",
					"Sit down. Every merc gets a cup of Earl Grey.",
				],
				page: "Tea breaks",
				path: "/docs/tea",
			},
			{
				heading: "Kettle rules",
				lines: [
					"Boil: Three minutes on the stove.",
					"Pour: Into the pot.",
					"Oolong: Minutes: 4. Price: 3 bars.",
				],
				page: "Tea breaks",
				path: "/docs/tea#kettle-rules",
			},
			{
				heading: "Kettle rules",
				lines: ["Season One has its own mug."],
				page: "Tea breaks",
				path: "/docs/tea#kettle-rules-1",
			},
			{
				heading: "Every biscuit",
				lines: ["Shortbread: at most 12 a day."],
				page: "Tea breaks",
				path: "/docs/tea#kettle-rules-1",
			},
		]);
	});

	test("an anchor is the docs site's own", () => {
		expect(anchorOf("XP for kills, assists and time")).toBe(
			"xp-for-kills-assists-and-time"
		);
		expect(anchorOf("Raid & Escort")).toBe("raid--escort");
	});
});

describe("The guide's search", () => {
	const search = new GuideSearch(sections);

	test("it quotes the lines that say it, as they stand", () => {
		const found = search.find("How many biscuits, shortbread?");
		expect(found?.section.path).toBe("/docs/tea#kettle-rules-1");
		expect(found?.lines).toEqual(["Shortbread: at most 12 a day."]);
	});

	test("it finds nothing rather than a page that does not fit", () => {
		expect(search.find("Where is my refund?")).toBeNull();
		expect(search.find("Hello")).toBeNull();
		expect(search.find("")).toBeNull();
		expect(new GuideSearch([]).find("tea")).toBeNull();
	});
});

describe("The real guide", () => {
	test("its pages are plain words, each with its address", () => {
		const paths = [
			"How do I link my Discord account?",
			"What is the 2x bank?",
			"How many players can be in a party?",
			"What does !settings do?",
			"How do I earn Australium bars?",
			"What happens on my birthday?",
			"What is an achievement coin?",
			"Is there a penalty for leaving a match?",
		].map((question) => guide().find(question)?.section.path);
		expect(paths).toEqual([
			"/docs/discord-bot#link-your-discord-account",
			"/docs/progression#weekly-2x-bank-and-streak",
			"/docs/lobby-and-queue#parties",
			"/docs/commands#the-guide-and-the-menu",
			"/docs/cosmetics#currency-australium-bars",
			"/docs/birthdays",
			"/docs/progression#achievements",
			"/docs/lobby-and-queue#crashes-leavers-and-no-shows",
		]);
	});

	test("the season's words are filled in, and no markup is left", () => {
		const reply = guideReply("When does the season end?");
		expect(reply.guide[0]?.path).toBe("/docs/seasons");
		expect(reply.text).not.toMatch(/%season|\*\*|<[A-Za-z]|\]\(/);
	});

	test("what it does not know goes to staff", () => {
		for (const text of [
			"How do I install Linux?",
			"What is the weather today?",
			"Wie funktioniert das?",
			"Je ne comprends pas",
		]) {
			const reply = guideReply(text);
			expect(reply).toMatchObject({ guide: [], stays: false });
			expect(reply.text).toContain("not a person");
		}
	});
});

describe("What is for staff", () => {
	test("a fault, an account, another player and a report id", () => {
		for (const text of [
			"My coin did not arrive",
			"The party invite is not working",
			"I was banned, why?",
			"How do I get a refund?",
			"There is a cheater on my server",
			"Can I talk to a human",
			"How do I delete my account?",
			"What is this: R-7KQ2M9XD",
			`How do contracts work? ${"It is a long story. ".repeat(20)}`,
		]) {
			expect([text, isForStaff(text)]).toEqual([text, true]);
		}
	});

	test("a question of how something works is not", () => {
		for (const text of [
			"How do contracts work?",
			"what happens when I lost a wave",
			"When do the daily maps change?",
			"Is there a penalty for leaving a match?",
		]) {
			expect([text, isForStaff(text)]).toEqual([text, false]);
		}
	});

	test("a greeting gets a word back and the guide stays", () => {
		const reply = guideReply("Hi there!");
		expect(reply).toMatchObject({ guide: [], stays: true });
		expect(reply.text).toContain("Talk to a person");
	});
});
