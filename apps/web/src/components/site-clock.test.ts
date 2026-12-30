import {
	afterEach,
	beforeAll,
	describe,
	expect,
	setSystemTime,
	test,
} from "bun:test";
import { sleep } from "bun";

import type * as PartyRequestModule from "./party-request";
import {
	askSiteTime,
	atSiteTime,
	everyFromSiteTime,
	nextSkew,
	siteNow,
} from "./site-clock";

// The API's time on a page whose device clock is minutes off. Example times
// only.

const API = Date.parse("2026-12-15T08:00:00.000Z");
const MINUTE = 60_000;

const realFetch = globalThis.fetch;
let askPartyDesk: typeof PartyRequestModule.askPartyDesk;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ askPartyDesk } = await import("./party-request"));
});

afterEach(() => {
	globalThis.fetch = realFetch;
	setSystemTime();
	askSiteTime()(new Date().toISOString());
});

function iso(at: number): string {
	return new Date(at).toISOString();
}

describe("the skew of the device clock", () => {
	test("a fast and a slow clock are both put right", () => {
		for (const off of [12 * MINUTE, -12 * MINUTE]) {
			const asked = API + off;
			expect(nextSkew(null, iso(API), asked, asked)).toBe(-off);
		}
	});

	test("a slow answer does not move the clock", () => {
		expect(nextSkew(0, iso(API), API, API + 20_000)).toBe(0);
		expect(nextSkew(-5000, iso(API), API, API + 20_000)).toBe(-5000);
	});

	test("a clock that was set again is followed", () => {
		const fast = API + 6 * MINUTE;
		expect(nextSkew(0, iso(API), fast, fast)).toBe(-6 * MINUTE);
		expect(nextSkew(-6 * MINUTE, iso(API), API, API)).toBe(0);
	});

	test("an answer without a real time changes nothing", () => {
		expect(nextSkew(-5000, "", API, API)).toBe(-5000);
		expect(nextSkew(null, "yesterday", API, API)).toBeNull();
	});
});

describe("the page's clock", () => {
	test("the party's answer sets it to the API's time", async () => {
		const fast = 12 * MINUTE;
		setSystemTime(new Date(API + fast));
		globalThis.fetch = (() =>
			Promise.resolve(
				Response.json({
					generatedAt: iso(API),
					invites: [],
					lobby: { generatedAt: iso(API), playlists: [] },
					me: { cleared: [], displayName: "Example Merc 1", steamId: "1" },
					open: true,
					party: {
						code: "ABCDEFGH",
						id: "example-party",
						members: [{ displayName: "Example Merc 1", steamId: "1" }],
						pending: [],
						selection: { entryIds: [], pick: "chosen" },
					},
					queue: null,
				})
			)) as unknown as typeof fetch;
		expect((await askPartyDesk("")).kind).toBe("status");
		expect(Math.abs(siteNow() - API)).toBeLessThan(1000);
	});
});

describe("waiting for a time of the API", () => {
	test("a fast clock does not end the wait early", async () => {
		// The device is 12 minutes ahead: by its clock both times are long over.
		askSiteTime()(iso(Date.now() - 12 * MINUTE));
		const ran: string[] = [];
		const stops = [
			atSiteTime(siteNow() + 20, () => ran.push("due")),
			atSiteTime(siteNow() + 5 * MINUTE, () => ran.push("later")),
		];
		expect(ran).toEqual([]);
		await sleep(100);
		expect(ran).toEqual(["due"]);
		for (const stop of stops) {
			stop();
		}
	});

	test("a wait that repeats tries again until it is stopped", async () => {
		let tries = 0;
		const stop = everyFromSiteTime(siteNow() + 20, 10, () => {
			tries += 1;
		});
		expect(tries).toBe(0);
		await sleep(150);
		expect(tries).toBeGreaterThanOrEqual(2);
		stop();
		const stopped = tries;
		await sleep(50);
		expect(tries).toBe(stopped);
	});

	test("a wait that was stopped never ends", async () => {
		let ran = false;
		atSiteTime(siteNow() + 20, () => {
			ran = true;
		})();
		await sleep(60);
		expect(ran).toBe(false);
	});
});
