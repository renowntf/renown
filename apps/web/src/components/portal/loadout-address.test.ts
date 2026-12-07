import { describe, expect, test } from "bun:test";

import { LOCKER_REDIRECTS } from "@/lib/old-addresses";
import { loadoutAddress } from "./loadout-address";

/** Where the server sends an old address: the redirect rules next.config.ts
 * uses, applied the way Next applies them (the first rule whose `has` and
 * `missing` hold wins, and the request's query rides along). The real server
 * is checked in the round 2 real-app run. */
function serverRedirect(address: string): string | null {
	const url = new URL(address, "https://renown.tf");
	for (const rule of LOCKER_REDIRECTS) {
		if (rule.source !== url.pathname) {
			continue;
		}
		const hasQuery = (key: string) => url.searchParams.has(key);
		const has = (rule.has ?? []).every(
			(entry) => entry.type === "query" && hasQuery(entry.key)
		);
		const missing = (rule.missing ?? []).every(
			(entry) => entry.type === "query" && !hasQuery(entry.key)
		);
		if (!(has && missing)) {
			continue;
		}
		const to = new URL(rule.destination, url);
		for (const [key, value] of url.searchParams) {
			to.searchParams.append(key, value);
		}
		return `${to.pathname}${to.search}`;
	}
	return null;
}

/** The address in the bar once the Loadout has read it. */
function landed(address: string): { bar: string; page: string } | null {
	const url = new URL(address, "https://renown.tf");
	const read = loadoutAddress(url.pathname, url.search, url.hash);
	return read ? { bar: read.rewrite ?? address, page: read.page } : null;
}

describe("old /locker addresses land on the right Loadout shelf", () => {
	test("the server sends /locker on to the Loadout with its query", () => {
		expect(serverRedirect("/locker")).toBe("/loadout?kind=paint");
		expect(serverRedirect("/locker?kind=hat")).toBe("/loadout?kind=hat");
		expect(serverRedirect("/locker?item=x")).toBe("/loadout?kind=paint&item=x");
		expect(serverRedirect("/locker?kind=hat&item=x")).toBe(
			"/loadout?kind=hat&item=x"
		);
		expect(serverRedirect("/loadout")).toBeNull();
	});

	test("the page turns ?kind into the shelf, as the old page did", () => {
		const via = (old: string) => landed(serverRedirect(old) ?? old);
		expect(via("/locker")).toEqual({
			bar: "/loadout#paint",
			page: "paint",
		});
		expect(via("/locker?kind=hat")).toEqual({
			bar: "/loadout#hat",
			page: "hat",
		});
		expect(via("/locker?item=x")).toEqual({
			bar: "/loadout?item=x#paint",
			page: "paint",
		});
		expect(via("/locker?kind=nonsense")).toEqual({
			bar: "/loadout#paint",
			page: "paint",
		});
	});

	test("a /locker address reached inside the portal reads the same", () => {
		expect(landed("/locker?kind=hat")).toEqual({
			bar: "/loadout#hat",
			page: "hat",
		});
		expect(landed("/locker/")).toEqual({
			bar: "/loadout#paint",
			page: "paint",
		});
	});

	test("the Loadout's own addresses stay as they are", () => {
		expect(landed("/loadout")).toEqual({ bar: "/loadout", page: "class" });
		expect(landed("/loadout#taunts")).toEqual({
			bar: "/loadout#taunts",
			page: "taunts",
		});
		expect(landed("/loadout?item=x#hat")).toEqual({
			bar: "/loadout?item=x#hat",
			page: "hat",
		});
		expect(landed("/mann-co#hat")).toBeNull();
	});
});
