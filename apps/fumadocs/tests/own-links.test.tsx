/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { SiteLink } from "../src/components/site-link";
import {
	MAIN_SITE_LINKS,
	MAIN_SITE_URL,
	UPDATE_PAGE,
} from "../src/lib/layout.shared";
import { linkTarget } from "../src/lib/own-links";
import { siteUrl } from "../src/lib/shared";

// The manual and renown.tf are one product (issue #119): a Markdown link to
// either stays in this tab, where Fumadocs would open every full address in
// a new one. Only a third-party site opens a new tab.

function link(href: string): string {
	return renderToStaticMarkup(<SiteLink href={href}>x</SiteLink>);
}

describe("links in the manual's pages", () => {
	test("renown.tf and the manual stay in the tab", () => {
		for (const href of [
			MAIN_SITE_URL,
			`${MAIN_SITE_URL}/play`,
			UPDATE_PAGE.href,
			`${siteUrl}/docs/contracts`,
			"https://renown.tf/season-0",
			"https://docs.renown.tf/docs/game-modes#missions",
			"https://aot.titan.tf",
		]) {
			const html = link(href);
			expect(html).toContain(`href="${href}"`);
			expect(html).not.toContain("_blank");
			expect(html).not.toContain("noopener");
		}
	});

	test("the top bar's and footer's main site links take no target", () => {
		for (const { href } of MAIN_SITE_LINKS) {
			expect(linkTarget(href)).toEqual({});
		}
	});

	test("a third-party site opens a new tab with no opener", () => {
		const html = link("https://github.com/AttackOnTeufort/AOT");
		expect(html).toContain('target="_blank"');
		expect(html).toContain('rel="noopener noreferrer"');
	});
});
