/// <reference types="bun" />

import {
	afterEach,
	beforeAll,
	describe,
	expect,
	setSystemTime,
	test,
} from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

import { askSiteTime } from "../site-clock";
import type * as CardsModule from "./notification-cards";

// Notices on a device whose clock is minutes off: a card that waits for an
// answer stays until the API's end time, and the list and the site's own
// notices read the same clock. Example times only.

const API = Date.parse("2026-12-15T08:00:00.000Z");
const MINUTE = 60_000;

let useSecondsLeft: typeof CardsModule.useSecondsLeft;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ useSecondsLeft } = await import("./notification-cards"));
});

afterEach(() => {
	setSystemTime();
	askSiteTime()(new Date().toISOString());
});

/** What a card with this end time counts from, with the device clock off. */
function secondsLeft(endsIn: number, off: number): string {
	setSystemTime(new Date(API + off));
	askSiteTime()(new Date(API).toISOString());
	const expiresAt = new Date(API + endsIn).toISOString();
	function Probe() {
		return <i>{useSecondsLeft(expiresAt)}</i>;
	}
	return renderToStaticMarkup(<Probe />);
}

describe("a card that waits for an answer", () => {
	test("a ready match and an invite keep their full time on a fast clock", () => {
		expect(secondsLeft(5 * MINUTE, 6 * MINUTE)).toBe("<i>300</i>");
		expect(secondsLeft(10 * MINUTE, 12 * MINUTE)).toBe("<i>600</i>");
	});

	test("a slow clock does not keep a card past its end", () => {
		expect(secondsLeft(0, -6 * MINUTE)).toBe("<i>0</i>");
	});
});

describe("the list and the site's own notices", () => {
	// Both run only in a browser, so this reads the code: the store's `now`
	// and the dates of the site's own notices come from the site's clock.
	test("never read the device clock", () => {
		for (const file of ["../use-notifications.ts", "notification-center.tsx"]) {
			const source = readFileSync(join(import.meta.dir, file), "utf8");
			expect(source).toContain("siteNow()");
			expect(source).not.toContain("Date.now()");
		}
	});

	test("the notifications answer sets the clock before the list takes it", () => {
		const source = readFileSync(
			join(import.meta.dir, "../use-notifications.ts"),
			"utf8"
		);
		const told = source.indexOf("tellTime(answer.serverTime)");
		expect(told).toBeGreaterThan(-1);
		expect(told).toBeLessThan(source.indexOf('answer, status: "ready"'));
	});
});
