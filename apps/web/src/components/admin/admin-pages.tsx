// The admin portal's areas and their pages: the side menu and the phone bar
// hold one link per area, and the strip under an area's heading holds its
// pages. Every page has its own address. An area opens only for a role that
// holds it (game-data admin-access.ts); the API checks the same areas on
// every request.

import type { AdminArea, StaffMe } from "@renown/game-data";
import type { Route } from "next";
import type { ReactNode } from "react";

import { TRADING_LIVE } from "../trading-live";
import { AdminGlyph } from "./admin-glyphs";

export type AdminPageId =
	| "announcements"
	| "application-limits"
	| "applications"
	| "bans"
	| "contracts"
	| "creators"
	| "log"
	| "maps"
	| "missions"
	| "muted"
	| "overview"
	| "players"
	| "playlists"
	| "ratings"
	| "reports"
	| "rotations"
	| "season"
	| "servers"
	| "team"
	| "tickets"
	| "trace"
	| "trades";

export interface AdminPage {
	area: AdminArea;
	href: Route;
	id: AdminPageId;
	/** Its tab in the area's strip. */
	label: string;
}

export interface AdminGroup {
	/** Only admins hold the area: it stands under "Admins only". */
	adminsOnly: boolean;
	area: AdminArea;
	/** A shorter word for the phone bar, when the name is too long for a slot. */
	barLabel?: string;
	icon: ReactNode;
	/** Its name in the side menu, the phone bar and the heading. */
	label: string;
	/** The one sentence under the heading. */
	line: string;
	pages: readonly AdminPage[];
}

function pagesOf(
	area: AdminArea,
	pages: readonly (readonly [AdminPageId, string, Route])[]
): AdminPage[] {
	return pages.map(([id, label, href]) => ({ area, href, id, label }));
}

export const ADMIN_GROUPS: readonly AdminGroup[] = [
	{
		adminsOnly: false,
		area: "overview",
		icon: <AdminGlyph name="overview" />,
		label: "Overview",
		line: "What needs a person right now.",
		pages: pagesOf("overview", [["overview", "Overview", "/admin"]]),
	},
	{
		adminsOnly: false,
		area: "moderation",
		barLabel: "Reports",
		icon: <AdminGlyph name="chat" />,
		label: "Moderation",
		line: "Reports, mutes and bans, and the trail of what happened.",
		pages: pagesOf("moderation", [
			["reports", "Reports", "/admin/moderation"],
			["muted", "Muted", "/admin/moderation/muted"],
			["trace", "Trace", "/admin/moderation/trace"],
			["ratings", "Match ratings", "/admin/moderation/ratings"],
			["log", "Staff log", "/admin/moderation/log"],
		]),
	},
	{
		adminsOnly: false,
		area: "players",
		icon: <AdminGlyph name="players" />,
		label: "Players",
		line: "Find a merc by name or Steam ID.",
		pages: pagesOf("players", [
			["players", "Players", "/admin/players"],
			// The API has no trades to show while trading is switched off.
			...(TRADING_LIVE
				? ([["trades", "Trades", "/admin/players/trades"]] as const)
				: []),
		]),
	},
	{
		adminsOnly: false,
		area: "applications",
		barLabel: "Applicants",
		icon: <AdminGlyph name="enlist" />,
		label: "Applications",
		line: "Mercs who want to be a moderator or a creator, and what each role asks for.",
		pages: pagesOf("applications", [
			["applications", "Queue", "/admin/applications"],
			["application-limits", "Limits", "/admin/applications/limits"],
		]),
	},
	{
		adminsOnly: false,
		area: "creators",
		icon: <AdminGlyph name="workshop" />,
		label: "Creators",
		line: "Steam Workshop items that creators sent for their page on Renown.",
		pages: pagesOf("creators", [["creators", "Queue", "/admin/creators"]]),
	},
	{
		adminsOnly: true,
		area: "support",
		icon: <AdminGlyph name="support" />,
		label: "Support",
		line: "What players wrote to staff, and the answers.",
		pages: pagesOf("support", [["tickets", "Tickets", "/admin/support"]]),
	},
	{
		adminsOnly: true,
		area: "season",
		icon: <AdminGlyph name="season" />,
		label: "Season",
		line: "What the season holds: dates, playlists, maps, missions, contracts and notices.",
		pages: pagesOf("season", [
			["season", "Schedule", "/admin/season"],
			["playlists", "Playlists", "/admin/season/playlists"],
			["rotations", "Rotations", "/admin/season/rotations"],
			["maps", "Maps", "/admin/season/maps"],
			["missions", "Missions", "/admin/season/missions"],
			["contracts", "Contracts", "/admin/season/contracts"],
			["announcements", "Announcements", "/admin/season/announcements"],
		]),
	},
	{
		adminsOnly: true,
		area: "servers",
		icon: <AdminGlyph name="servers" />,
		label: "Servers",
		line: "How many servers may run, and what each one runs.",
		pages: pagesOf("servers", [
			["servers", "Cap and builds", "/admin/servers"],
			["bans", "Admins and bans", "/admin/servers/staff"],
		]),
	},
	{
		adminsOnly: true,
		area: "team",
		icon: <AdminGlyph name="team" />,
		label: "Team",
		line: "Who helps run Renown, and what each of them may do.",
		pages: pagesOf("team", [["team", "Team", "/admin/team"]]),
	},
];

const ALL_PAGES = ADMIN_GROUPS.flatMap((group) => group.pages);

export function adminPage(id: AdminPageId): AdminPage {
	const page = ALL_PAGES.find((entry) => entry.id === id);
	if (!page) {
		throw new Error(`No admin page ${id}`);
	}
	return page;
}

export function groupOf(page: AdminPage): AdminGroup {
	const group = ADMIN_GROUPS.find((entry) => entry.area === page.area);
	if (!group) {
		throw new Error(`No admin area ${page.area}`);
	}
	return group;
}

/** The address an area opens on: its first page. */
export function areaHref(group: AdminGroup): Route {
	return (group.pages[0] as AdminPage).href;
}

/** The areas a staff session may open, each with its pages. */
export function groupsFor(me: StaffMe): AdminGroup[] {
	return ADMIN_GROUPS.filter((group) => me.areas.includes(group.area));
}

/** Whether a staff session may open a page. */
export function mayOpenPage(me: StaffMe | null, page: AdminPage): boolean {
	return me !== null && me.areas.includes(page.area);
}

/** The page at an address, the longest match first: /admin is the
 *  Overview only when nothing deeper matches. */
export function pageAt(pathname: string): AdminPage | null {
	const path = pathname.replace(/\/+$/, "") || "/";
	return (
		[...ALL_PAGES]
			.sort((a, b) => b.href.length - a.href.length)
			.find((page) => path === page.href || path.startsWith(`${page.href}/`)) ??
		null
	);
}
