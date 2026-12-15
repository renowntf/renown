// The admin portal's pages, grouped by job: the side nav (desktop and
// iPad), the phone section bar and each page's own check all read this
// list. A page opens only for a role whose areas hold its area (game-data
// admin-access.ts); the API checks the same areas on every request.

import type { AdminArea, StaffMe } from "@renown/game-data";
import type { Route } from "next";
import type { ReactNode } from "react";

import { Glyph } from "@/components/portal/shared";

import { AdminGlyph } from "./admin-glyphs";

export type AdminPageId =
	| "bans"
	| "chat"
	| "contracts"
	| "notices"
	| "overview"
	| "players"
	| "pools"
	| "ratings"
	| "rotations"
	| "season"
	| "servers"
	| "team"
	| "trace";

export interface AdminPage {
	area: AdminArea;
	href: Route;
	icon: ReactNode;
	id: AdminPageId;
	/** The short word in the phone bar. */
	label: string;
	/** The page's heading and its name in the side nav. */
	title: string;
}

export interface AdminGroup {
	area: AdminArea;
	label: string;
	pages: readonly AdminPage[];
}

export const ADMIN_GROUPS: readonly AdminGroup[] = [
	{
		area: "overview",
		label: "Overview",
		pages: [
			{
				area: "overview",
				href: "/admin",
				icon: <AdminGlyph name="overview" />,
				id: "overview",
				label: "Overview",
				title: "Overview",
			},
		],
	},
	{
		area: "moderation",
		label: "Moderation",
		pages: [
			{
				area: "moderation",
				href: "/admin/moderation",
				icon: <AdminGlyph name="chat" />,
				id: "chat",
				label: "Chat",
				title: "Chat moderation",
			},
			{
				area: "moderation",
				href: "/admin/moderation/trace",
				icon: <AdminGlyph name="trace" />,
				id: "trace",
				label: "Trace",
				title: "Trace a report",
			},
			{
				area: "moderation",
				href: "/admin/moderation/ratings",
				icon: <Glyph name="star" />,
				id: "ratings",
				label: "Ratings",
				title: "Match ratings",
			},
		],
	},
	{
		area: "players",
		label: "Players",
		pages: [
			{
				area: "players",
				href: "/admin/players",
				icon: <AdminGlyph name="players" />,
				id: "players",
				label: "Players",
				title: "Player lookup",
			},
		],
	},
	{
		area: "season",
		label: "Season and content",
		pages: [
			{
				area: "season",
				href: "/admin/season",
				icon: <AdminGlyph name="season" />,
				id: "season",
				label: "Season",
				title: "Season and playlists",
			},
			{
				area: "season",
				href: "/admin/season/rotations",
				icon: <AdminGlyph name="rotations" />,
				id: "rotations",
				label: "Rotations",
				title: "Playlist rotations",
			},
			{
				area: "season",
				href: "/admin/season/pools",
				icon: <AdminGlyph name="maps" />,
				id: "pools",
				label: "Pools",
				title: "Maps and missions",
			},
			{
				area: "season",
				href: "/admin/season/contracts",
				icon: <Glyph name="tab-contracts" />,
				id: "contracts",
				label: "Contracts",
				title: "Contracts and rewards",
			},
			{
				area: "season",
				href: "/admin/season/notices",
				icon: <AdminGlyph name="notices" />,
				id: "notices",
				label: "Notices",
				title: "Announcements",
			},
		],
	},
	{
		area: "servers",
		label: "Servers",
		pages: [
			{
				area: "servers",
				href: "/admin/servers",
				icon: <AdminGlyph name="servers" />,
				id: "servers",
				label: "Servers",
				title: "Server cap and builds",
			},
			{
				area: "servers",
				href: "/admin/servers/staff",
				icon: <AdminGlyph name="bans" />,
				id: "bans",
				label: "Bans",
				title: "Server admins and bans",
			},
		],
	},
	{
		area: "team",
		label: "Team",
		pages: [
			{
				area: "team",
				href: "/admin/team",
				icon: <AdminGlyph name="team" />,
				id: "team",
				label: "Team",
				title: "Staff team",
			},
		],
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

export function groupOf(page: AdminPage): AdminGroup | undefined {
	return ADMIN_GROUPS.find((group) => group.area === page.area);
}

/** The groups a staff session may open, each with its pages. */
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
