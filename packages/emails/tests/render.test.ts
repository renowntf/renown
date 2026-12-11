// One render test per email: every template and variant, account emails
// included, comes out of the one shared layout with a dark twin, a clean
// plain-text version and no gaps where data went missing.

import { describe, expect, test } from "bun:test";
import {
	ACCOUNT_EMAIL_EXAMPLES,
	ACCOUNT_EMAIL_IDS,
	ACCOUNT_EXAMPLE_CONTEXT,
	EMAIL_EXAMPLE_VARIANTS,
	EMAIL_EXAMPLES,
	EXAMPLE_CONTEXT,
	esc,
	LAYOUT_MARK,
	type RenderedEmail,
	renderAccountEmail,
	renderEmail,
} from "../src/index";

const DARK_QUERY = "@media (prefers-color-scheme:dark){";
const LOGO = "https://renown.tf/icons/manifest-icon-512.png";
const TAG = /<\/?[a-z][^>]*>/i;
const ENTITY = /&(amp|nbsp|lt|gt|quot|rarr|middot|#\d+);/;
const MISSING = /\bundefined\b|\bNaN\b|\[object Object\]|\bnull\b/;
const BUTTON = /class="btn"/g;
const BLANK_GAP = /\n\s*\n\s*\n/;
const HREF = /\shref="([^"]*)"/g;
const ABSOLUTE = /^(https:\/\/|mailto:)/;

type AnyRender = (id: string, data: unknown, ctx: never) => RenderedEmail;
const render = renderEmail as unknown as AnyRender;
const renderAccount = renderAccountEmail as unknown as AnyRender;

const cases: [string, () => RenderedEmail][] = [
	...Object.entries(EMAIL_EXAMPLES).map(
		([id, data]) =>
			[id, () => render(id, data, EXAMPLE_CONTEXT as never)] as [
				string,
				() => RenderedEmail,
			]
	),
	...Object.entries(EMAIL_EXAMPLE_VARIANTS).map(
		([name, v]) =>
			[name, () => render(v.id, v.data, EXAMPLE_CONTEXT as never)] as [
				string,
				() => RenderedEmail,
			]
	),
	...ACCOUNT_EMAIL_IDS.map(
		(id) =>
			[
				`account-${id}`,
				() =>
					renderAccount(
						id,
						ACCOUNT_EMAIL_EXAMPLES[id],
						ACCOUNT_EXAMPLE_CONTEXT as never
					),
			] as [string, () => RenderedEmail]
	),
];

/** The words a reader sees: the html without its tags, styles and comments. */
function visible(html: string): string {
	return html
		.replace(/<style[\s\S]*?<\/style>/g, "")
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/<[^>]+>/g, " ");
}

describe.each(cases)("render %s", (_name, make) => {
	const mail = make();

	test("sits on the shared layout, with the logo and the dark twin", () => {
		expect(mail.html).toContain(`class="bg-page ${LAYOUT_MARK}"`);
		expect(mail.html).toContain(LOGO);
		expect(mail.html).toContain(DARK_QUERY);
		expect(mail.html).toContain("[data-ogsc] ");
		expect(mail.html).toContain(esc(mail.preheader.slice(0, 40)));
	});

	test("has at most one main button", () => {
		expect((mail.html.match(BUTTON) ?? []).length).toBeLessThanOrEqual(1);
	});

	test("plain text has no HTML and starts with the Renown line", () => {
		expect(mail.text).toStartWith("RENOWN | ");
		expect(mail.text).not.toMatch(TAG);
		expect(mail.text).not.toMatch(ENTITY);
		expect(mail.text).not.toMatch(BLANK_GAP);
	});

	test("nothing missing: no undefined, null or NaN on show", () => {
		for (const part of [mail.subject, mail.preheader, mail.text]) {
			expect(part).not.toMatch(MISSING);
		}
		expect(visible(mail.html)).not.toMatch(MISSING);
	});

	test("every link is absolute", () => {
		const links = [...mail.html.matchAll(HREF)].map((m) => m[1] ?? "");
		expect(links.length).toBeGreaterThan(0);
		for (const href of links) {
			expect(href).toMatch(ABSOLUTE);
		}
	});
});
