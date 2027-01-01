import { afterAll, beforeEach, describe, expect, test } from "bun:test";

import {
	keepPageForSteam,
	keepReturnPath,
	returnPathIn,
	takeReturnPath,
} from "./return-path";

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;

describe("the page to come back to after signing in again", () => {
	test("is kept for a quarter of an hour", () => {
		const kept = `${NOW} /admin/team?tab=mods`;
		expect(returnPathIn(kept, NOW)).toBe("/admin/team?tab=mods");
		expect(returnPathIn(kept, NOW + 15 * MINUTE)).toBe("/admin/team?tab=mods");
		expect(returnPathIn(kept, NOW + 15 * MINUTE + 1)).toBeNull();
		expect(returnPathIn(kept, NOW - 1)).toBeNull();
	});

	test("is a page of this site and nothing else", () => {
		for (const path of [
			"https://example.com",
			"//example.com",
			"/\\example.com",
			"javascript:alert(1)",
			"",
		]) {
			expect(returnPathIn(`${NOW} ${path}`, NOW)).toBeNull();
		}
		expect(returnPathIn("/admin", NOW)).toBeNull();
		expect(returnPathIn(null, NOW)).toBeNull();
	});
});

describe("the page on show when Steam is pressed", () => {
	const real = globalThis.window;
	const kept = new Map<string, string>();

	/** Puts the browser on a page of the site. */
	function on(page: string) {
		const { hash, pathname, search } = new URL(page, "https://renown.tf");
		globalThis.window = {
			location: { hash, pathname, search },
			sessionStorage: {
				getItem: (key: string) => kept.get(key) ?? null,
				removeItem: (key: string) => kept.delete(key),
				setItem: (key: string, value: string) => kept.set(key, value),
			},
		} as unknown as typeof window;
	}

	beforeEach(() => kept.clear());
	afterAll(() => {
		globalThis.window = real;
	});

	test("is the one to come back to, with its query and its part", () => {
		for (const page of ["/loadout", "/store?cart=1#taunts", "/pass"]) {
			on(page);
			keepPageForSteam();
			expect(takeReturnPath() as string | null).toBe(page);
			expect(takeReturnPath()).toBeNull();
		}
	});

	test("is Play after Play and the enlistment page, whatever was kept", () => {
		for (const page of ["/", "/enlist"]) {
			on("/support");
			keepReturnPath();
			on(page);
			keepPageForSteam();
			expect(takeReturnPath()).toBeNull();
		}
	});

	test("stays the one before the sign-in page", () => {
		on("/support");
		keepReturnPath();
		on("/login");
		keepPageForSteam();
		expect(takeReturnPath() as string | null).toBe("/support");
	});
});
