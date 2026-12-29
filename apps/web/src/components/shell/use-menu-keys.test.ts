import { describe, expect, test } from "bun:test";

import { menuTabs, NO_SEASON_TAB, RECORDS_TABS, seasonTab } from "./tabs";
import { menuKey, menuKeyRows } from "./use-menu-keys";

// The menu once the boards hold a real game record (the Records gate is
// open); the closed menu has its own test below.
const OPEN = menuTabs(NO_SEASON_TAB, RECORDS_TABS);
const lobby = { lobby: true, tab: "portal", tabs: OPEN } as const;
const records = { lobby: false, tab: "records", tabs: OPEN } as const;

describe("menuKeyRows", () => {
	test("the number keys on the list end at the last tab the menu shows", () => {
		const menus = [
			{ last: "6", tabs: menuTabs() },
			{ last: "7", tabs: OPEN },
			{ last: "8", tabs: menuTabs(seasonTab("winter"), RECORDS_TABS) },
		];
		for (const { last, tabs } of menus) {
			expect(menuKeyRows(tabs)[0]?.keys).toEqual(["1", last]);
			expect(menuKey(last, { ...lobby, tabs })).not.toBeNull();
			expect(menuKey(String(Number(last) + 1), { ...lobby, tabs })).toBeNull();
		}
	});
});

describe("menuKey", () => {
	test("while the boards are closed, 1 to 6 cover the menu and none opens them", () => {
		const closed = { lobby: true, tab: "portal" } as const;
		expect(menuKey("6", closed)).toEqual({ kind: "tab", tab: "contracts" });
		expect(menuKey("7", closed)).toBeNull();
		expect(menuKey("8", closed)).toBeNull();
		expect(menuKey("q", closed)).toEqual({ kind: "tab", tab: "contracts" });
	});

	test("1 to 7 open the screens in the menu's order, the Pass right after Play", () => {
		expect(menuKey("1", records)).toEqual({ kind: "tab", tab: "portal" });
		expect(menuKey("2", lobby)).toEqual({ kind: "tab", tab: "pass" });
		expect(menuKey("3", lobby)).toEqual({ kind: "tab", tab: "loadout" });
		expect(menuKey("7", lobby)).toEqual({ kind: "tab", tab: "records" });
		expect(menuKey("8", lobby)).toBeNull();
	});

	test("Q and E step through the menu and wrap at its ends", () => {
		expect(menuKey("e", lobby)).toEqual({ kind: "tab", tab: "pass" });
		expect(menuKey("q", lobby)).toEqual({ kind: "tab", tab: "records" });
		expect(menuKey("E", records)).toEqual({ kind: "tab", tab: "portal" });
		expect(menuKey("Q", records)).toEqual({ kind: "tab", tab: "contracts" });
	});

	test("Escape goes back to the lobby, and from the lobby opens the menu", () => {
		expect(menuKey("Escape", records)).toEqual({ kind: "back" });
		expect(menuKey("Escape", lobby)).toEqual({ kind: "menu" });
	});

	test("Space presses Play only in the lobby", () => {
		expect(menuKey(" ", lobby)).toEqual({ kind: "play" });
		expect(menuKey(" ", records)).toBeNull();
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
			"records",
		]);
		expect(tabs[0]?.label).toBe("Smissmas");
		// Every key moves up one: 1 is the event, 2 is Play, 8 is Records.
		expect(menuKey("1", { ...lobby, tabs })).toEqual({
			kind: "tab",
			tab: "season",
		});
		expect(menuKey("2", { ...records, tabs })).toEqual({
			kind: "tab",
			tab: "portal",
		});
		expect(menuKey("8", { ...lobby, tabs })).toEqual({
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
				"records",
			]);
			expect(menuKey("1", { ...records, tabs })).toEqual({
				kind: "tab",
				tab: "portal",
			});
			expect(menuKey("8", { ...lobby, tabs })).toBeNull();
		}
	});
});
