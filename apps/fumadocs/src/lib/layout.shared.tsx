import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";

import { gitConfig } from "./shared";

/** The main site. NEXT_PUBLIC_MAIN_SITE_URL points the docs at a staging host. */
export const MAIN_SITE_URL = (
	process.env.NEXT_PUBLIC_MAIN_SITE_URL ?? "https://renown.tf"
).replace(/\/$/, "");

export interface SiteLink {
	href: string;
	label: string;
}

/** renown.tf's own tabs, in the main site's order (apps/web renown-portal
 * TABS), up to the boards. */
export const MAIN_SITE_LINKS: readonly SiteLink[] = [
	{ href: `${MAIN_SITE_URL}/play`, label: "Play" },
	{ href: `${MAIN_SITE_URL}/pass`, label: "Pass" },
	{ href: `${MAIN_SITE_URL}/loadout`, label: "Loadout" },
	{ href: `${MAIN_SITE_URL}/items`, label: "Items" },
	{ href: `${MAIN_SITE_URL}/mann-co`, label: "Store" },
	{ href: `${MAIN_SITE_URL}/contracts`, label: "Contracts" },
];

/** renown.tf's last tab, the boards: Records (Stats became part of it on
 * 12 Dec 2026). It shows only while one of its boards has rows
 * (components/board-links.tsx), as on renown.tf itself, where a page with
 * every board empty answers 404. `page` is the page's id in renown.tf's
 * answer (game-data board-kinds.ts). */
export const BOARD_LINKS: readonly (SiteLink & {
	page: "records";
})[] = [
	{ href: `${MAIN_SITE_URL}/records`, label: "Records", page: "records" },
];

/** Where renown.tf answers its per-board gate: { open, pages }. */
export const BOARDS_GATE_URL = `${MAIN_SITE_URL}/records-open.json`;

/**
 * The holiday event's tab on the main site ("Smissmas"), the first tab of
 * the row while the winter dress is on (apps/web components/shell/tabs.ts).
 * The event's page is also the way to the major update page from the top
 * bar.
 */
export const SEASON_EVENT_LINK: SiteLink = {
	href: `${MAIN_SITE_URL}/event`,
	label: "Smissmas",
};

/**
 * The major update page on the main site, in the shape of Valve's own TF2
 * update minisites (apps/web app/season-0). The manual links to it from the
 * home page, the sidebar and the footer. It goes by the update's own name,
 * never by a season, as the main site names it (apps/web
 * components/season-0/season-update.ts; tests/update-page.test.ts holds the
 * two together): "The Renown Major Update" over "The Foundry".
 */
export const UPDATE_PAGE = {
	href: `${MAIN_SITE_URL}/season-0`,
	label: "The Renown Major Update",
	name: "The Foundry",
} as const;

/**
 * The site header and footer (components/site-header.tsx, site-footer.tsx)
 * stand in for Fumadocs' navbar, and renown.tf has no light mode, so the
 * theme switch is off. Search lives in the site header.
 */
export function baseOptions(): BaseLayoutProps {
	return {
		// The repository is private for now; a link to it would 404.
		githubUrl: gitConfig.isPublic
			? `https://github.com/${gitConfig.user}/${gitConfig.repo}`
			: undefined,
		nav: {
			title: (
				<span className="rn-nav-title">
					<i aria-hidden="true" />
					Field manual
				</span>
			),
			url: "/docs",
		},
		searchToggle: { enabled: false },
		themeSwitch: { enabled: false },
	};
}
