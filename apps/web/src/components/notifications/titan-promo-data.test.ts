import { describe, expect, test } from "bun:test";

import {
	showTitanPromo,
	TITAN_PROMO_CLOSED_MARK,
	TITAN_PROMO_COPY,
	TITAN_PROMO_DISMISSED,
	TITAN_URL,
	titanPromoClosedScript,
	titanPromoDismissKey,
	titanPromoUrl,
	titanPromoVersion,
} from "./titan-promo-data";

/** En and em dash, by code so this file holds neither. */
const DASHES = [String.fromCharCode(0x20_13), String.fromCharCode(0x20_14)];

describe("titanPromoUrl", () => {
	test("adds Renown's tracking tags to the Titan link", () => {
		const url = new URL(titanPromoUrl());
		expect(url.origin).toBe("https://titan.tf");
		expect(url.pathname).toBe("/");
		expect(url.searchParams.get("utm_source")).toBe("renown");
		expect(url.searchParams.get("utm_medium")).toBe("banner");
		expect(url.searchParams.get("utm_campaign")).toBe("sister-community");
	});

	test("gives the exact link", () => {
		expect(titanPromoUrl()).toBe(
			"https://titan.tf/?utm_source=renown&utm_medium=banner&utm_campaign=sister-community"
		);
	});

	test("keeps other query values and replaces old tags", () => {
		const url = new URL(
			titanPromoUrl("https://titan.tf/servers?mode=jump&utm_source=x")
		);
		expect(url.pathname).toBe("/servers");
		expect(url.searchParams.get("mode")).toBe("jump");
		expect(url.searchParams.getAll("utm_source")).toEqual(["renown"]);
	});

	test("points at Titan over https", () => {
		expect(TITAN_URL.startsWith("https://")).toBe(true);
	});
});

describe("copy", () => {
	test("has no em or en dashes", () => {
		for (const text of Object.values(TITAN_PROMO_COPY)) {
			for (const dash of DASHES) {
				expect(text.includes(dash)).toBe(false);
			}
		}
	});

	test("stays short enough for one strip", () => {
		expect(TITAN_PROMO_COPY.title.length).toBeLessThanOrEqual(24);
		expect(TITAN_PROMO_COPY.body.length).toBeLessThanOrEqual(80);
		expect(TITAN_PROMO_COPY.cta.length).toBeLessThanOrEqual(16);
	});
});

describe("titanPromoVersion and the dismiss key", () => {
	test("is stable for the same copy", () => {
		expect(titanPromoVersion()).toBe(titanPromoVersion());
		expect(titanPromoDismissKey()).toBe(
			`renown.titan-promo.dismissed.${titanPromoVersion()}`
		);
	});

	test("changes when any line of the copy changes", () => {
		const base = titanPromoVersion();
		for (const field of ["tag", "title", "body", "cta"] as const) {
			const copy = {
				...TITAN_PROMO_COPY,
				[field]: `${TITAN_PROMO_COPY[field]}!`,
			};
			expect(titanPromoVersion(copy)).not.toBe(base);
		}
	});

	test("changes when the link changes", () => {
		expect(
			titanPromoVersion(
				TITAN_PROMO_COPY,
				titanPromoUrl("https://titan.tf/play")
			)
		).not.toBe(titanPromoVersion());
	});

	test("so new copy gets a new key", () => {
		const copy = { ...TITAN_PROMO_COPY, title: "Fancy some PvP?" };
		expect(titanPromoDismissKey(titanPromoVersion(copy))).not.toBe(
			titanPromoDismissKey()
		);
	});
});

describe("showTitanPromo", () => {
	test("shows when on and never closed", () => {
		expect(showTitanPromo(true, null)).toBe(true);
	});

	test("hides once closed for this copy", () => {
		expect(showTitanPromo(true, TITAN_PROMO_DISMISSED)).toBe(false);
	});

	test("ignores a stray value under the key", () => {
		expect(showTitanPromo(true, "")).toBe(true);
		expect(showTitanPromo(true, "0")).toBe(true);
	});

	test("hides everywhere when switched off", () => {
		expect(showTitanPromo(false, null)).toBe(false);
		expect(showTitanPromo(false, TITAN_PROMO_DISMISSED)).toBe(false);
	});
});

describe("titanPromoClosedScript", () => {
	/** Runs the line against a stored value; the marks it set on <html>. */
	function run(stored: Record<string, string>, throws = false): string[] {
		const marks: string[] = [];
		const localStorage = {
			getItem: (key: string) => {
				if (throws) {
					throw new Error("private mode");
				}
				return stored[key] ?? null;
			},
		};
		const document = {
			documentElement: { setAttribute: (name: string) => marks.push(name) },
		};
		new Function("localStorage", "document", titanPromoClosedScript())(
			localStorage,
			document
		);
		return marks;
	}

	test("marks the page when the strip was closed for this copy", () => {
		expect(run({ [titanPromoDismissKey()]: TITAN_PROMO_DISMISSED })).toEqual([
			TITAN_PROMO_CLOSED_MARK,
		]);
	});

	test("leaves it alone when never closed, or closed for older copy", () => {
		expect(run({})).toEqual([]);
		expect(
			run({ [titanPromoDismissKey("old")]: TITAN_PROMO_DISMISSED })
		).toEqual([]);
	});

	test("does nothing where storage can't be read", () => {
		expect(run({}, true)).toEqual([]);
	});
});
