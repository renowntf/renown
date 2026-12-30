import { afterEach, describe, expect, setSystemTime, test } from "bun:test";

import { publishSeasonTheme } from "@/components/season-theme";

import {
	keptTheme,
	SEASON_THEME_KEY,
	seasonBootScript,
	themeToKeep,
} from "./season-boot-script";

// The holiday dress ends with the holiday, also on the pages that never ask
// the API for the theme (/season-0, /enlist, /brand), and also for a visitor
// who was here in December.

const CHRISTMAS = new Date("2026-12-25T12:00:00.000Z");
const LAST_DAY = new Date("2027-01-07T23:59:00.000Z");
const AFTER = new Date("2027-01-08T00:00:00.000Z");
const FEBRUARY = new Date("2027-02-10T12:00:00.000Z");

const realWindow = globalThis.window;

afterEach(() => {
	setSystemTime();
	globalThis.window = realWindow;
});

/** The theme the line at the top of the page marks <html> with. */
function dressOn(day: Date, stored: string | null, search = ""): string {
	setSystemTime(day);
	const marks: string[] = [];
	new Function("localStorage", "document", "location", seasonBootScript())(
		{ getItem: (key: string) => (key === SEASON_THEME_KEY ? stored : null) },
		{
			documentElement: {
				setAttribute: (_: string, theme: string) => marks.push(theme),
			},
		},
		{ search }
	);
	return marks.join();
}

/** What this device keeps after the API sent a theme on a day. */
function keptAfter(day: Date, theme: string): string | null {
	setSystemTime(day);
	const kept = new Map<string, string>();
	globalThis.window = {
		localStorage: {
			getItem: (key: string) => kept.get(key) ?? null,
			setItem: (key: string, value: string) => kept.set(key, value),
		},
	} as unknown as typeof window;
	publishSeasonTheme(theme);
	return kept.get(SEASON_THEME_KEY) ?? null;
}

describe("the season's dress before the first paint", () => {
	test("a visitor of December has no Smissmas left after 7 January", () => {
		const kept = keptAfter(CHRISTMAS, "winter");
		expect(dressOn(LAST_DAY, kept)).toBe("winter");
		expect(dressOn(AFTER, kept)).toBe("foundry");
		expect(dressOn(FEBRUARY, kept)).toBe("foundry");
	});

	test("a visitor of November sees Smissmas from 1 December", () => {
		const kept = keptAfter(new Date("2026-11-20T12:00:00.000Z"), "foundry");
		expect(dressOn(CHRISTMAS, kept)).toBe("winter");
	});

	test("a theme kept without its day gives way to the calendar", () => {
		expect(dressOn(FEBRUARY, "winter")).toBe("foundry");
		expect(dressOn(CHRISTMAS, "foundry")).toBe("winter");
	});

	test("a page built in December follows the visitor's own day", () => {
		setSystemTime(CHRISTMAS);
		const built = seasonBootScript();
		setSystemTime(FEBRUARY);
		expect(seasonBootScript()).toBe(built);
		expect(dressOn(FEBRUARY, null)).toBe("foundry");
		expect(dressOn(new Date("2027-10-31T12:00:00.000Z"), null)).toBe(
			"halloween"
		);
	});

	test("a theme pinned in Admin holds while the calendar stays the same", () => {
		const kept = keptAfter(CHRISTMAS, "foundry");
		expect(dressOn(LAST_DAY, kept)).toBe("foundry");
		expect(dressOn(FEBRUARY, keptAfter(FEBRUARY, "winter"))).toBe("winter");
	});

	test("a preview in the address goes first, an unknown one is ignored", () => {
		expect(dressOn(FEBRUARY, null, "?season-theme=winter")).toBe("winter");
		expect(dressOn(FEBRUARY, null, "?season-theme=easter")).toBe("foundry");
	});
});

describe("the theme kept on the device", () => {
	test("reads back as the line at the top of the page does", () => {
		const kept = themeToKeep("winter", CHRISTMAS);
		expect(keptTheme(kept, LAST_DAY)).toBe("winter");
		expect(keptTheme(kept, AFTER)).toBeNull();
		for (const broken of [null, "", "winter", "easter|winter"]) {
			expect(keptTheme(broken, CHRISTMAS)).toBeNull();
		}
	});
});
