// The pages no tab in the menu opens (portal/portal-routes.ts TAB_ROUTES).
// No screen ends in a footer, so the system menu, the one Escape opens on
// every screen (shell/system-menu.tsx), lists them under Pages.
// lib/route-links.ts checks that every public page is a tab, in this list,
// or has a reason to be neither. No markup.

import {
	CREATORS_HREF,
	PLAYLIST_IDS,
	playlistById,
	playlistPage,
} from "@renown/game-data";

import { MAPS_HREF } from "../components/records-routes";
import { SEASON_UPDATE } from "../components/season-0/season-update";
import { AOT_SITE_URL } from "./aot-addresses";

export interface SiteLink {
	/** A site path ("/enlist"), or a full address for another site. */
	href: string;
	label: string;
}

export interface SiteLinkGroup {
	label: string;
	links: readonly SiteLink[];
}

/** The field manual's own site (apps/fumadocs); renown.tf/docs sends there. */
export const DOCS_HREF =
	process.env.NEXT_PUBLIC_DOCS_URL ?? "https://docs.renown.tf";

/** The brand kit, the support chat and the report form: big buttons of the
 * system menu. */
export const BRAND_HREF = "/brand";
export const REPORT_HREF = "/report";
export const SUPPORT_HREF = "/support";

/** The live matches: every public match on now. Not a tab: the match bar
 * opens it during a match. */
export const LIVE_HREF = "/live";

/** The Mission workshop, where players make their own missions. */
export const WORKSHOP_HREF = "/workshop";

/** The system menu's Pages, in short groups. */
export const MENU_PAGES: readonly SiteLinkGroup[] = [
	{
		label: "Play",
		links: [
			...PLAYLIST_IDS.map((id) => ({
				href: playlistPage(id),
				label: playlistById(id).label,
			})),
			{ href: AOT_SITE_URL, label: "Attack on Teufort" },
			{ href: WORKSHOP_HREF, label: "Mission workshop" },
		],
	},
	{
		label: "Watch",
		links: [
			{ href: LIVE_HREF, label: "Live matches" },
			{ href: MAPS_HREF, label: "Map records" },
			{ href: CREATORS_HREF, label: "Workshop creators" },
		],
	},
	{
		label: "Season",
		links: [
			{ href: SEASON_UPDATE.href, label: SEASON_UPDATE.name },
			{ href: "/enlist", label: "Enlist" },
		],
	},
	{
		label: "Help",
		links: [
			{ href: "/apply", label: "Apply as staff or creator" },
			{ href: "/creators/submit", label: "Submit a Workshop item" },
		],
	},
];
