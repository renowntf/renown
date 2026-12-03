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

/** renown.tf's own tabs, in the main site's order (apps/web renown-portal TABS). */
export const MAIN_SITE_LINKS: readonly SiteLink[] = [
	{ href: `${MAIN_SITE_URL}/play`, label: "Play" },
	{ href: `${MAIN_SITE_URL}/loadout`, label: "Loadout" },
	{ href: `${MAIN_SITE_URL}/items`, label: "Items" },
	{ href: `${MAIN_SITE_URL}/mann-co`, label: "Store" },
	{ href: `${MAIN_SITE_URL}/contracts`, label: "Contracts" },
	{ href: `${MAIN_SITE_URL}/stats`, label: "Stats" },
	{ href: `${MAIN_SITE_URL}/records`, label: "Records" },
];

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
