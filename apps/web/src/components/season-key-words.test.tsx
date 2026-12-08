import { beforeAll, describe, expect, test } from "bun:test";
import {
	buildLevelsAnswer,
	DEFAULT_SEASON,
	LAUNCH_UPDATE,
	TIMER_ALL_TIME,
} from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import { scopeLabel } from "./mvm-stats-view";
import type { PrestigeStrip as PrestigeStripType } from "./portal/prestige-strip";
import { periodInLine, periodLabel } from "./timer-words";

// Records periods, the stats' season scope and the season stars name a
// season from the season config (seasonKeyLabel): the launch update's key
// reads The Foundry, the running season its label, and no page builds
// "Season <number>" from a key or a number (naming rule of 8 Dec 2026).
// Example data only.

let PrestigeStrip: typeof PrestigeStripType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ PrestigeStrip } = await import("./portal/prestige-strip"));
}, 30_000);

const SEASON_NUMBER = /season \d/i;
/** The words before the stars' title, if any. */
const STARS_LINE = /<div class="ml-prestige__season"><small>([^<]*)/;
/** A running season on the monthly schedule, as Admin could have it. */
const RUNNING = { id: "season-4", label: "Season 4 · Smissmas 2027" };

describe("records periods", () => {
	test("all time, the launch update and the running season", () => {
		expect(periodLabel(TIMER_ALL_TIME, RUNNING)).toBe("All time");
		expect(periodLabel(LAUNCH_UPDATE.seasonKey, RUNNING)).toBe(
			LAUNCH_UPDATE.shortName
		);
		expect(periodLabel("season-4", RUNNING)).toBe(RUNNING.label);
	});

	test("another season is an earlier season, never a number", () => {
		expect(periodLabel("season-3", RUNNING)).toBe("Earlier season");
		expect(periodLabel("season-3", RUNNING)).not.toMatch(SEASON_NUMBER);
	});

	test("inside a line, common words go lower case and names stay", () => {
		expect(periodInLine(TIMER_ALL_TIME, RUNNING)).toBe("all time");
		expect(periodInLine("season-3", RUNNING)).toBe("an earlier season");
		expect(periodInLine(LAUNCH_UPDATE.seasonKey, RUNNING)).toBe(
			LAUNCH_UPDATE.shortName
		);
		expect(periodInLine("season-4", RUNNING)).toBe(RUNNING.label);
	});
});

describe("the stats' season scope", () => {
	test("names the running season, or says Season", () => {
		expect(scopeLabel("career", 4, RUNNING)).toBe("Career");
		expect(scopeLabel("season", 4, RUNNING)).toBe(RUNNING.label);
		expect(scopeLabel("season", 3, RUNNING)).toBe("Season");
		// Before the first season number arrives.
		expect(scopeLabel("season", 0, RUNNING)).toBe("Season");
	});
});

describe("the season stars", () => {
	function starsLine(seasonNumber: number | null): string {
		const answer = buildLevelsAnswer({
			careerXp: 1_200_000,
			classSeconds: {},
			classXp: {},
			paid: [],
			seasonNumber,
			seasonOvertimeXp: 76_400,
			steamId: "76561198000000000",
			weaponCounts: {},
		});
		const html = renderToStaticMarkup(
			<PrestigeStrip answer={answer} running={DEFAULT_SEASON} />
		).replaceAll("<!-- -->", "");
		return html.match(STARS_LINE)?.[1] ?? "";
	}

	test("name the running season from its config", () => {
		expect(starsLine(DEFAULT_SEASON.number)).toBe(
			`Stars in ${DEFAULT_SEASON.label}`
		);
	});

	test("say Season stars for another season, never its number", () => {
		expect(starsLine(7)).toBe("Season stars");
		expect(starsLine(null)).toBe("Season stars");
	});
});
