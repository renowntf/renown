import { beforeAll, describe, expect, mock, test } from "bun:test";
import { DEFAULT_ADMIN_CONFIG } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import { splitSectionTabs } from "../nav/section-tabs";
import type * as RoomModule from "./admin-control-room";
import type * as NavModule from "./admin-nav";

// Loaded after the API address is set: the web env needs it to load.
let AdminControlRoom: typeof RoomModule.AdminControlRoom;
let ADMIN_SECTION_IDS: typeof NavModule.ADMIN_SECTION_IDS;
let ADMIN_TABS: typeof NavModule.ADMIN_TABS;

// The panels that read their own admin API stand in as markers, as in
// admin-gate.test.tsx: this test is about where the tabs lead.
const FETCHING_PANELS = [
	["./admin-enlistments", "AdminEnlistments"],
	["./admin-server-cap", "AdminServerCap"],
	["./admin-chat", "AdminChat"],
	["../notifications/admin-announcements", "AdminAnnouncements"],
	["../portal/admin-match-ratings", "AdminMatchRatings"],
] as const;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	for (const [path, name] of FETCHING_PANELS) {
		mock.module(path, () => ({ [name]: () => <i>{`panel:${name}`}</i> }));
	}
	({ AdminControlRoom } = await import("./admin-control-room"));
	({ ADMIN_SECTION_IDS, ADMIN_TABS } = await import("./admin-nav"));
});

const tabIds = () => ADMIN_TABS.map((tab) => tab.id);

describe("The admin phone bar", () => {
	test("has one tab per control room section, none twice", () => {
		expect(new Set(tabIds()).size).toBe(ADMIN_TABS.length);
		expect(tabIds().sort()).toEqual(Object.values(ADMIN_SECTION_IDS).sort());
	});

	test("leads every tab to a section of the control room", () => {
		const html = renderToStaticMarkup(
			<AdminControlRoom initialConfig={DEFAULT_ADMIN_CONFIG} />
		);
		for (const id of tabIds()) {
			expect(html).toContain(`id="${id}"`);
		}
	});

	test("wraps each fetching panel in its own section", () => {
		const html = renderToStaticMarkup(
			<AdminControlRoom initialConfig={DEFAULT_ADMIN_CONFIG} />
		);
		const wrapped: Record<string, string> = {
			AdminAnnouncements: ADMIN_SECTION_IDS.notices,
			AdminChat: ADMIN_SECTION_IDS.chat,
			AdminEnlistments: ADMIN_SECTION_IDS.enlist,
			AdminMatchRatings: ADMIN_SECTION_IDS.ratings,
			AdminServerCap: ADMIN_SECTION_IDS.servers,
		};
		for (const [name, id] of Object.entries(wrapped)) {
			expect(html).toContain(`id="${id}"><i>panel:${name}</i></div>`);
		}
	});

	test("keeps Enlist, Servers, Chat and Season in the bar, the rest behind More", () => {
		const { bar, more } = splitSectionTabs(ADMIN_TABS);
		expect(bar.map((tab) => tab.label)).toEqual([
			"Enlist",
			"Servers",
			"Chat",
			"Season",
		]);
		expect(more.map((tab) => tab.label)).toEqual([
			"Staff",
			"Notices",
			"Ratings",
			"Rules",
			"Birthdays",
			"Maps",
			"Workshop",
			"Missions",
			"Contracts",
		]);
	});

	test("gives every tab a short label that fits its slot", () => {
		for (const tab of ADMIN_TABS) {
			expect(tab.label.length).toBeLessThanOrEqual(9);
		}
	});
});
