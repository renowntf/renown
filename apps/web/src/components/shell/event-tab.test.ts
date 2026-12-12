import { describe, expect, test } from "bun:test";

import { eventScreenGone, menuTabs, seasonTab } from "./tabs";

// nav-10: /event after the event. The Event tab hides when no event runs;
// its screen must not stay open with no tab lit.
describe("the event's screen after the event", () => {
	const during = menuTabs(seasonTab("winter"));
	const after = menuTabs(seasonTab("foundry"));

	test("during Smissmas the event's screen stays", () => {
		expect(during.some((entry) => entry.id === "season")).toBe(true);
		expect(eventScreenGone("season", during)).toBe(false);
	});

	test("after it, the event's screen gives way to Play", () => {
		expect(after.some((entry) => entry.id === "season")).toBe(false);
		expect(eventScreenGone("season", after)).toBe(true);
	});

	test("no other screen is sent away, Live included", () => {
		for (const tab of ["portal", "pass", "loadout", "live"] as const) {
			expect(eventScreenGone(tab, after)).toBe(false);
		}
	});
});
