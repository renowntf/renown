import {
	afterEach,
	beforeAll,
	describe,
	expect,
	setSystemTime,
	test,
} from "bun:test";

import type * as LoadModule from "@/lib/season-event-load";

import { eventMeta, eventNames } from "./event-meta";

// A shared /event link after Smissmas must not invite people to an event
// that is over. Example answers only.

const DURING = new Date("2027-01-07T12:00:00.000Z");
const AFTER = new Date("2027-01-08T12:00:00.000Z");

let load: typeof LoadModule;
const realFetch = globalThis.fetch;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://api.test";
	load = await import("@/lib/season-event-load");
});

afterEach(() => {
	globalThis.fetch = realFetch;
	setSystemTime();
});

function runningOn(day: Date, theme: string | null) {
	setSystemTime(day);
	globalThis.fetch = (() =>
		Promise.resolve(
			theme === null
				? Response.json({ error: "Not found" }, { status: 404 })
				: Response.json({ season: { label: "Season 1", number: 1, theme } })
		)) as unknown as typeof fetch;
	return load.eventRunning();
}

describe("the holiday event's page for search engines and link previews", () => {
	test("the event ends after 7 January, with or without the API", async () => {
		for (const theme of ["auto", null]) {
			expect(await runningOn(DURING, theme)).toBe(true);
			expect(await runningOn(AFTER, theme)).toBe(false);
		}
	});

	test("a theme pinned in Admin decides", async () => {
		expect(await runningOn(AFTER, "winter")).toBe(true);
		expect(await runningOn(DURING, "foundry")).toBe(false);
	});

	test("while it runs: the event's own words and picture", () => {
		const meta = eventMeta(true, "Smissmas event");
		expect(meta.title).toBe("Smissmas event");
		expect(meta.openGraph).not.toHaveProperty("images");
		expect(meta).not.toHaveProperty("robots");
	});

	test("after it: no Smissmas, the site's picture, out of search", () => {
		const meta = eventMeta(false, "Smissmas event");
		expect(JSON.stringify(meta)).not.toContain("Smissmas");
		expect(meta.openGraph).toHaveProperty("images");
		expect(meta.robots).toEqual({ follow: true, index: false });
	});

	test("the heading and the breadcrumb follow the event too", () => {
		expect(eventNames(true, "Smissmas event")).toEqual({
			crumb: "Smissmas",
			heading: "Smissmas event",
		});
		expect(JSON.stringify(eventNames(false, "Smissmas event"))).not.toContain(
			"Smissmas"
		);
	});
});
