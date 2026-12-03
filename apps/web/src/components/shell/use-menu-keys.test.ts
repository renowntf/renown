import { describe, expect, test } from "bun:test";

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
});
