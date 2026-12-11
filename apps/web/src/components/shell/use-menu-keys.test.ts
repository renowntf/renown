import { describe, expect, test } from "bun:test";

import { menuTabs, NO_SEASON_TAB, RECORDS_TABS, seasonTab } from "./tabs";
import { menuKey } from "./use-menu-keys";

// The menu once the boards hold a real game record (the Stats and Records
// gate is open); the closed menu has its own test below.
const OPEN = menuTabs(NO_SEASON_TAB, RECORDS_TABS);
const lobby = { lobby: true, tab: "portal", tabs: OPEN } as const;
const stats = { lobby: false, tab: "stats", tabs: OPEN } as const;

describe("menuKey", () => {
	test("while the boards are closed, 1 to 6 cover the menu and none opens them", () => {
		const closed = { lobby: true, tab: "portal" } as const;
		expect(menuKey("6", closed)).toEqual({ kind: "tab", tab: "contracts" });
		expect(menuKey("7", closed)).toBeNull();
		expect(menuKey("8", closed)).toBeNull();
		expect(menuKey("q", closed)).toEqual({ kind: "tab", tab: "contracts" });
	});

	test("1 to 8 open the screens in the menu's order, the Pass right after Play", () => {
		expect(menuKey("1", stats)).toEqual({ kind: "tab", tab: "portal" });
		expect(menuKey("2", lobby)).toEqual({ kind: "tab", tab: "pass" });
		expect(menuKey("3", lobby)).toEqual({ kind: "tab", tab: "loadout" });
		expect(menuKey("8", lobby)).toEqual({ kind: "tab", tab: "records" });
		expect(menuKey("9", lobby)).toBeNull();
	});

	test("Q and E step through the menu and wrap at its ends", () => {
		expect(menuKey("e", lobby)).toEqual({ kind: "tab", tab: "pass" });
		expect(menuKey("q", lobby)).toEqual({ kind: "tab", tab: "records" });
		expect(menuKey("E", stats)).toEqual({ kind: "tab", tab: "records" });
		expect(menuKey("Q", stats)).toEqual({ kind: "tab", tab: "contracts" });
	});

	test("Escape goes back to the lobby, and from the lobby opens the menu", () => {
		expect(menuKey("Escape", stats)).toEqual({ kind: "back" });
		expect(menuKey("Escape", lobby)).toEqual({ kind: "menu" });
	});

	test("Space presses Play only in the lobby", () => {
		expect(menuKey(" ", lobby)).toEqual({ kind: "play" });
		expect(menuKey(" ", stats)).toBeNull();
	});

	test("other keys do nothing", () => {
		expect(menuKey("a", lobby)).toBeNull();
		expect(menuKey("Enter", lobby)).toBeNull();
	});
	test("while the holiday event runs, its tab comes first", () => {
		const tabs = menuTabs(seasonTab("winter"), RECORDS_TABS);
		const event = { lobby: false, tab: "season", tabs } as const;
		expect(tabs.map((entry) => entry.id)).toEqual([
			"season",
			"portal",
			"pass",
			"loadout",
			"inventory",
			"shop",
			"contracts",
			"stats",
			"records",
		]);
		expect(tabs[0]?.label).toBe("Smissmas");
		// Every key moves up one: 1 is the event, 2 is Play, 9 is Records.
		expect(menuKey("1", { ...lobby, tabs })).toEqual({
			kind: "tab",
			tab: "season",
		});
		expect(menuKey("2", { ...stats, tabs })).toEqual({
			kind: "tab",
			tab: "portal",
		});
		expect(menuKey("9", { ...lobby, tabs })).toEqual({
			kind: "tab",
			tab: "records",
		});
		// Q and E step through the same row and wrap at its ends.
		expect(menuKey("q", { ...lobby, tabs })).toEqual({
			kind: "tab",
			tab: "season",
		});
		expect(menuKey("e", event)).toEqual({ kind: "tab", tab: "portal" });
		expect(menuKey("q", event)).toEqual({ kind: "tab", tab: "records" });
	});

	test("outside a holiday event its tab hides and Play is first again", () => {
		for (const theme of ["foundry", "halloween", undefined]) {
			const tabs = menuTabs(seasonTab(theme), RECORDS_TABS);
			expect(tabs.map((entry) => entry.id)).toEqual([
				"portal",
				"pass",
				"loadout",
				"inventory",
				"shop",
				"contracts",
				"stats",
				"records",
			]);
			expect(menuKey("1", { ...stats, tabs })).toEqual({
				kind: "tab",
				tab: "portal",
			});
			expect(menuKey("9", { ...lobby, tabs })).toBeNull();
		}
	});
});
