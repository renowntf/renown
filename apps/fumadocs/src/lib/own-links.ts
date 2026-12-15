import {
	type LinkTargetProps,
	linkTargetProps,
	opensNewTab,
} from "@renown/game-data/own-links";

import { MAIN_SITE_URL } from "./layout.shared";
import { siteUrl } from "./shared";

/*
 * The manual and renown.tf are one product: a link between them stays in
 * the tab, so Back works both ways. Only a third-party site opens a new tab.
 * The rule is the main site's (packages/game-data/src/own-links.ts); this
 * adds the hosts the build points at (a staging site and its manual).
 */

/** The main site and this manual, staging hosts included. */
export const OWN_ORIGINS: readonly string[] = [MAIN_SITE_URL, siteUrl];

/** True only for a third-party site's address. */
export function leavesSite(href: string | null | undefined): boolean {
	return opensNewTab(href, OWN_ORIGINS);
}

/** target and rel for a link: none for our own sites, a new tab for a
 * third-party site. Spread onto the anchor. */
export function linkTarget(href: string | null | undefined): LinkTargetProps {
	return linkTargetProps(href, OWN_ORIGINS);
}
