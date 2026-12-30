import { afterEach, beforeAll, describe, expect, test } from "bun:test";

import type * as ManifestModule from "../app/manifest";
import { seasonNameAt } from "./season-name";
import type * as LoadModule from "./season-name-load";

// The words that invite a merc to a season name the one in force, also after
// the season they were built in is over. Example answers only.

let load: typeof LoadModule;
let manifest: typeof ManifestModule.default;
const realFetch = globalThis.fetch;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://api.test";
	load = await import("./season-name-load");
	manifest = (await import("../app/manifest")).default;
});

afterEach(() => {
	globalThis.fetch = realFetch;
});

function apiAnswers(body: unknown, status = 200) {
	globalThis.fetch = (() =>
		Promise.resolve(
			Response.json(body, { status })
		)) as unknown as typeof fetch;
}

describe("the name of the season in force", () => {
	test("by the clock: the next season from the day after the last one", () => {
		expect(seasonNameAt(new Date("2027-01-15T23:59:59.000Z"))).toBe("Season 1");
		expect(seasonNameAt(new Date("2027-01-16T00:00:00.000Z"))).toBe("Season 2");
	});

	test("from the API's season, on the installed app's shortcut too", async () => {
		apiAnswers({ season: { label: "Season 7 · Scream", number: 7 } });
		expect(await load.loadSeasonName()).toBe("Season 7");
		const names = (await manifest()).shortcuts?.map((entry) => entry.name);
		expect(names).toContain("Enlist for Season 7");
	});

	test("by the clock while the API cannot say", async () => {
		const now = seasonNameAt(new Date());
		apiAnswers({ error: "Not found" }, 404);
		expect(await load.loadSeasonName()).toBe(now);
		apiAnswers({ season: { label: "" } });
		expect(await load.loadSeasonName()).toBe(now);
	});
});
