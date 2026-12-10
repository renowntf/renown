import { describe, expect, test } from "bun:test";
import {
	EMAIL_EXAMPLE_VARIANTS,
	EMAIL_EXAMPLES,
	EXAMPLE_CONTEXT,
	type RenderedEmail,
	recordsPageUrl,
	renderEmail,
} from "../src/index";

const RECORDS_PATH = "/records/player/";
const BLANK_GAP = /\n\s*\n\s*\n/;

/** How many characters two strings share from the start. */
function sharedHead(a: string, b: string): number {
	const limit = Math.min(a.length, b.length);
	let index = 0;
	while (index < limit && a[index] === b[index]) {
		index += 1;
	}
	return index;
}

function reversed(value: string): string {
	return value.split("").reverse().join("");
}

/**
 * What the open render has that the closed one lacks, or null when the two
 * differ by more than one unbroken stretch: proof that closing the page drops
 * one block and leaves nothing else behind.
 */
function removedStretch(open: string, closed: string): string | null {
	const head = sharedHead(open, closed);
	const tail = Math.min(
		sharedHead(reversed(open), reversed(closed)),
		closed.length - head
	);
	return head + tail === closed.length
		? open.slice(head, open.length - tail)
		: null;
}

interface RecordsCase {
	name: string;
	render: (recordsPageOpen: boolean) => RenderedEmail;
	/** Words that exist only for the link. */
	words: readonly string[];
}

const cases: RecordsCase[] = [
	{
		name: "achievement",
		render: (recordsPageOpen) =>
			renderEmail(
				"achievement",
				{ ...EMAIL_EXAMPLES.achievement, recordsPageOpen },
				EXAMPLE_CONTEXT
			),
		words: ["See my record"],
	},
	{
		name: "monthly-report",
		render: (recordsPageOpen) =>
			renderEmail(
				"monthly-report",
				{ ...EMAIL_EXAMPLES["monthly-report"], recordsPageOpen },
				EXAMPLE_CONTEXT
			),
		words: [
			"Your records",
			"on your records page",
			"Share my records",
			`renown.tf${RECORDS_PATH}`,
		],
	},
	{
		name: "season-recap",
		render: (recordsPageOpen) =>
			renderEmail(
				"season-recap",
				{ ...EMAIL_EXAMPLES["season-recap"], recordsPageOpen },
				EXAMPLE_CONTEXT
			),
		words: ["See my season record"],
	},
];

describe.each(cases)("records link in $name", ({ render, words }) => {
	const open = render(true);
	const closed = render(false);

	test("page open: the link and its words are there", () => {
		for (const part of [open.html, open.text]) {
			expect(part).toContain(`https://renown.tf${RECORDS_PATH}`);
			for (const word of words) {
				expect(part.toLowerCase()).toContain(word.toLowerCase());
			}
		}
	});

	test("page closed: the link and its words are gone", () => {
		for (const part of [closed.html, closed.text]) {
			expect(part).not.toContain(RECORDS_PATH);
			for (const word of words) {
				expect(part.toLowerCase()).not.toContain(word.toLowerCase());
			}
		}
	});

	test("page closed: only the link's block drops, nothing empty is left", () => {
		const html = removedStretch(open.html, closed.html);
		const text = removedStretch(open.text, closed.text);
		expect(html).toContain(RECORDS_PATH);
		expect(text).toContain(RECORDS_PATH);
		expect(closed.text).not.toMatch(BLANK_GAP);
		expect(closed.subject).toBe(open.subject);
		expect(closed.preheader).toBe(open.preheader);
	});
});

describe("recordsPageUrl", () => {
	test("links the page only while it is open and has a merc", () => {
		expect(
			recordsPageUrl(EXAMPLE_CONTEXT, {
				recordsPageOpen: true,
				steamId: "76561198000000001",
			})
		).toBe("https://renown.tf/records/player/76561198000000001");
		expect(
			recordsPageUrl(EXAMPLE_CONTEXT, {
				recordsPageOpen: false,
				steamId: "76561198000000001",
			})
		).toBeNull();
		expect(
			recordsPageUrl(EXAMPLE_CONTEXT, { recordsPageOpen: true, steamId: null })
		).toBeNull();
	});

	test("a season recap with no merc has no link, open or not", () => {
		const mail = renderEmail(
			"season-recap",
			{
				...EMAIL_EXAMPLES["season-recap"],
				recordsPageOpen: true,
				steamId: null,
			},
			EXAMPLE_CONTEXT
		);
		expect(mail.html).not.toContain(RECORDS_PATH);
		expect(mail.html).not.toContain("See my season record");
	});
});

describe("preview sender", () => {
	// The preview tool cannot know whether a made-up merc has a timed run, so
	// every example says the page is closed and carries no records link.
	const previews: [string, { recordsPageOpen: boolean }][] = [
		["achievement", EMAIL_EXAMPLES.achievement],
		["achievement-single", EMAIL_EXAMPLE_VARIANTS["achievement-single"].data],
		["monthly-report", EMAIL_EXAMPLES["monthly-report"]],
		[
			"monthly-report-quiet",
			EMAIL_EXAMPLE_VARIANTS["monthly-report-quiet"].data,
		],
		["season-recap", EMAIL_EXAMPLES["season-recap"]],
		["season-announcement", EMAIL_EXAMPLE_VARIANTS["season-announcement"].data],
	];

	test.each(previews)("%s sets recordsPageOpen false", (_name, data) => {
		expect(data.recordsPageOpen).toBe(false);
	});

	test("no example email links a records page", () => {
		for (const [id, data] of Object.entries(EMAIL_EXAMPLES)) {
			const mail = renderEmail(
				id as keyof typeof EMAIL_EXAMPLES,
				data as never,
				EXAMPLE_CONTEXT
			);
			expect(mail.html).not.toContain(RECORDS_PATH);
			expect(mail.text).not.toContain(RECORDS_PATH);
		}
	});
});
