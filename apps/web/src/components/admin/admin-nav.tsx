"use client";

// The control room's sections, for the phone section bar. The control room
// (admin-control-room.tsx) wraps each section in a NavSection with one of
// these ids; on a phone the bar scrolls to them and marks the one on screen.
// The first four get the bar's slots, the rest go behind More.

import { ScrollSectionNav } from "@/components/nav/scroll-section-nav";
import type { SectionTab } from "@/components/nav/section-tabs";
import { Glyph } from "@/components/portal/shared";

import { AdminGlyph } from "./admin-glyphs";

/** The id of each control room section a tab can scroll to. */
export const ADMIN_SECTION_IDS = {
	birthdays: "admin-birthdays",
	chat: "admin-chat",
	contracts: "admin-contracts",
	enlist: "admin-enlistments",
	maps: "admin-map-pool",
	missions: "admin-mission-pool",
	notices: "admin-announcements",
	ratings: "admin-ratings",
	rules: "admin-playlist-rules",
	season: "admin-season",
	servers: "admin-server-cap",
	staff: "admin-staff",
	workshop: "admin-community-maps",
} as const;

const ids = ADMIN_SECTION_IDS;

/** Most used first: the bar's slots go to the top of the list. */
export const ADMIN_TABS: readonly SectionTab[] = [
	{
		icon: <AdminGlyph name="enlist" />,
		id: ids.enlist,
		label: "Enlist",
		title: "Enlistment list",
	},
	{
		icon: <AdminGlyph name="servers" />,
		id: ids.servers,
		label: "Servers",
		title: "Server cap",
	},
	{
		icon: <AdminGlyph name="chat" />,
		id: ids.chat,
		label: "Chat",
		title: "Chat moderation",
	},
	{
		icon: <AdminGlyph name="staff" />,
		id: ids.staff,
		label: "Staff",
		title: "Server staff and bans",
	},
	{ icon: <AdminGlyph name="season" />, id: ids.season, label: "Season" },
	{
		icon: <AdminGlyph name="notices" />,
		id: ids.notices,
		label: "Notices",
		title: "Announcements",
	},
	{
		icon: <Glyph name="star" />,
		id: ids.ratings,
		label: "Ratings",
		title: "Match ratings",
	},
	{
		icon: <AdminGlyph name="rules" />,
		id: ids.rules,
		label: "Rules",
		title: "Playlist rules",
	},
	{
		icon: <AdminGlyph name="birthdays" />,
		id: ids.birthdays,
		label: "Birthdays",
	},
	{
		icon: <AdminGlyph name="maps" />,
		id: ids.maps,
		label: "Maps",
		title: "Map pool",
	},
	{
		icon: <AdminGlyph name="workshop" />,
		id: ids.workshop,
		label: "Workshop",
		title: "Community maps",
	},
	{
		icon: <Glyph name="missions" />,
		id: ids.missions,
		label: "Missions",
		title: "Mission pool",
	},
	{
		icon: <Glyph name="tab-contracts" />,
		id: ids.contracts,
		label: "Contracts",
		title: "Contracts and rewards",
	},
];

/** The control room's phone bar. Nothing of it shows from the md width up. */
export function AdminNav() {
	return <ScrollSectionNav label="Admin sections" tabs={ADMIN_TABS} />;
}
