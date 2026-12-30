import { beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { LiveMatch } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type * as WavesModule from "./live-board-waves";
import type * as ListModule from "./live-watch-list";

// How the live board stands on a small screen and in endless survival, and
// what the live page says when the API does not answer.

let WaveTrack: typeof WavesModule.WaveTrack;
let WatchFailed: typeof ListModule.WatchFailed;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ WaveTrack } = await import("./live-board-waves"));
	({ WatchFailed } = await import("./live-watch-list"));
}, 30_000);

const css = (name: string) =>
	readFileSync(join(import.meta.dir, `../../styles/live/${name}.css`), "utf8");

/** The first rule of a selector, from a place in the sheet on. */
function rule(sheet: string, selector: string, from = 0): string {
	const at = sheet.indexOf(`${selector} {`, from);
	expect(at).toBeGreaterThan(-1);
	return sheet.slice(at, sheet.indexOf("}", at));
}

const NOW = Date.parse("2026-12-15T10:00:00.000Z");

function track(fields: Partial<LiveMatch>) {
	const match = {
		mapId: "mvm_coaltown",
		phase: "wave",
		players: [],
		robotsLeft: null,
		robotsTotal: null,
		wave: 14,
		waveStars: [],
		waves: null,
		...fields,
	} as unknown as LiveMatch;
	return renderToStaticMarkup(<WaveTrack match={match} now={NOW} />);
}

describe("the strip under the ticket", () => {
	test("is not there with no wave tile, robot count or wait to show", () => {
		expect(track({ waves: 40 })).toBe("");
	});

	test("is there between waves, and with a robot count", () => {
		expect(track({ phase: "setup", waves: 40 })).toContain("lv-waves");
		expect(track({ robotsLeft: 4, robotsTotal: 9, waves: 40 })).toContain(
			"lv-waves"
		);
		expect(track({ wave: 2, waves: 6 })).toContain("lv-waves");
	});
});

describe("the ticket's word", () => {
	test("Endless is smaller than a wave number, on a phone too", () => {
		expect(rule(css("head"), ".lv-clock b.is-word")).toContain(
			"font-size: 34px"
		);
		expect(rule(css("narrow"), ".lv-clock b.is-word")).toContain(
			"font-size: 22px"
		);
	});
});

describe("the board on a narrow screen", () => {
	test("the Big map button stands above the map, not on it", () => {
		const big = css("radar-big");
		const narrow = big.indexOf("@media (max-width: 1099px)");
		expect(narrow).toBeGreaterThan(-1);
		expect(rule(big, ".lv-radar__grow", narrow)).toContain("position: static");
	});

	test("the big map fades into the dark, not into the page behind it", () => {
		const big = css("radar-big");
		const behind = rule(big, ".lv-radar.is-big::before");
		expect(behind).toContain("position: fixed");
		expect(behind).toContain("inset: 0");
		expect(behind).toContain("background: #0c0a09");
	});

	test("a tag has no room for a square before it, so it lines up", () => {
		expect(rule(css("head"), ".lv-head li:has(.rn-tag)::before")).toContain(
			"display: none"
		);
	});
});

describe("the live page without an answer", () => {
	const failed = (inMatch: boolean) =>
		renderToStaticMarkup(
			<WatchFailed inMatch={inMatch} onOpenPlay={() => undefined} />
		);

	test("says so and leads on to Play", () => {
		expect(failed(false)).toContain("The live matches did not load");
		expect(failed(false)).toContain("Play</button>");
	});

	test("offers no Play to a merc in a match", () => {
		expect(failed(true)).not.toContain("<button");
	});
});
