import { describe, expect, test } from "bun:test";

import { menuTabs, seasonTab } from "./tabs";
import { menuKey } from "./use-menu-keys";

const lobby = { lobby: true, tab: "portal" } as const;
const stats = { lobby: false, tab: "stats" } as const;

describe("menuKey", () => {
	test("1 to 7 open the screens in the menu's order", () => {
		expect(menuKey("1", stats)).toEqual({ kind: "tab", tab: "portal" });
		expect(menuKey("2", lobby)).toEqual({ kind: "tab", tab: "loadout" });
		expect(menuKey("7", lobby)).toEqual({ kind: "tab", tab: "records" });
		expect(menuKey("8", lobby)).toBeNull();
	});

	test("Q and E step through the menu and wrap at its ends", () => {
		expect(menuKey("e", lobby)).toEqual({ kind: "tab", tab: "loadout" });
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
		const tabs = menuTabs(seasonTab("winter"));
		const event = { lobby: false, tab: "season", tabs } as const;
		expect(tabs.map((entry) => entry.id)).toEqual([
			"season",
			"portal",
			"loadout",
			"inventory",
			"shop",
			"contracts",
			"stats",
			"records",
		]);
		expect(tabs[0]?.label).toBe("Smissmas");
		// Every key moves up one: 1 is the event, 2 is Play, 8 is Records.
		expect(menuKey("1", { ...lobby, tabs })).toEqual({
			kind: "tab",
			tab: "season",
		});
		expect(menuKey("2", { ...stats, tabs })).toEqual({
			kind: "tab",
			tab: "portal",
		});
		expect(menuKey("8", { ...lobby, tabs })).toEqual({
			kind: "tab",
			tab: "records",
		});
		expect(menuKey("9", { ...lobby, tabs })).toBeNull();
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
			const tabs = menuTabs(seasonTab(theme));
			expect(tabs.map((entry) => entry.id)).toEqual([
				"portal",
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
			expect(menuKey("8", { ...lobby, tabs })).toBeNull();
		}
	});
});
