import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type * as CountdownModule from "./countdown";
import type * as PlaylistDataModule from "./playlist-data";
import { askSiteTime } from "./site-clock";

// The parts that tick, as the server draws them: at the page's own time, so
// the browser's first pass shows the same. Example times only.

const NOW = Date.parse("2026-12-09T08:00:07.000Z");
const MINUTE = 60_000;

/** An end time, half a second over so that a slow run reads the same. */
const inMs = (ms: number) => new Date(NOW + ms + 500).toISOString();

const sameClock = () => askSiteTime()(new Date().toISOString());

let clock: typeof CountdownModule;
let ServerNow: typeof PlaylistDataModule.ServerNow;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	clock = await import("./countdown");
	({ ServerNow } = await import("./playlist-data"));
}, 30_000);

beforeEach(sameClock);
afterEach(sameClock);

describe("the countdown", () => {
	const left = (ms: number) =>
		renderToStaticMarkup(
			<ServerNow value={NOW}>
				<clock.Countdown endsAt={inMs(ms)} />
			</ServerNow>
		);

	test("shows the time left at the time of the page", () => {
		expect(left(65_000)).toBe("0:01:05");
		expect(left(85 * 60 * MINUTE)).toBe("3d 13h");
	});

	test("stands at zero once the time is over", () => {
		expect(left(-MINUTE)).toBe("0:00:00");
	});

	test("counts to the API's end on a clock that runs fast", () => {
		askSiteTime()(new Date(Date.now() - 12 * MINUTE).toISOString());
		expect(left(-10 * MINUTE)).toBe("0:02:00");
	});

	test("is empty while the page has no time", () => {
		expect(renderToStaticMarkup(<clock.Countdown endsAt={inMs(0)} />)).toBe("");
	});
});

describe("a part that gets the clock", () => {
	test("has the time of the page", () => {
		expect(
			renderToStaticMarkup(
				<ServerNow value={NOW}>
					<clock.WithClock>{(now) => now - NOW}</clock.WithClock>
				</ServerNow>
			)
		).toBe("0");
	});

	test("has it in steps of ten seconds where only ages show", () => {
		expect(
			renderToStaticMarkup(
				<ServerNow value={NOW}>
					<clock.WithSlowClock>{(now) => NOW - now}</clock.WithSlowClock>
				</ServerNow>
			)
		).toBe("7000");
	});

	test("waits while the page has no time", () => {
		expect(
			renderToStaticMarkup(<clock.WithClock>{() => "here"}</clock.WithClock>)
		).toBe("");
	});
});
