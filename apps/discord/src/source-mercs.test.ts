import { describe, expect, test } from "bun:test";
import { ACHIEVEMENTS, COSMETIC_CATALOG } from "@renown/game-data";

import type { Merc } from "./data";
import {
	type MercStanding,
	readClassLine,
	readMerc,
	readProfile,
	readRank,
	readStats,
	showcaseLabel,
	type StandingReader,
} from "./source-mercs";
import type { ApiReader } from "./source-read";

// The merc reads over the API's public per-merc routes. The reader below
// stands in for the API: example answers only.

const ADA = "76561198000007001";
const merc: Merc = { displayName: "Example Ada", steamId: ADA };
const title = COSMETIC_CATALOG.find((item) => item.kind === "title");
const coin = ACHIEVEMENTS[0];

const standing: MercStanding = {
	careerLevel: 42,
	careerPlace: 3,
	country: "SG",
	displayName: "Example Ada",
	seasonLevel: 12,
	seasonPlace: null,
	steamId: ADA,
};

const levels = {
	classes: [
		{
			classId: "soldier",
			level: 7,
			maxed: false,
			seconds: 3600,
			stats: { damage: 5000, kills: 40 },
			weapons: [
				{ id: "rocket_launcher", level: 9, strange: "Hale's Own" },
				{ id: "shotgun", level: 3, strange: "Strange" },
				{ id: "shovel", level: 2, strange: "Strange" },
				{ id: "gunboats", level: 1, strange: "Strange" },
			],
		},
	],
	prestige: {
		careerXp: 120_000,
		prestige: 1,
		rank: 2,
		tier: 3,
		title: "Example prestige",
	},
	season: {
		seasonNumber: 4,
		stars: 2,
		title: "Example star",
		xpIntoStar: 0,
		xpPerStar: 100,
	},
	steamId: ADA,
	titles: ["Example title"],
};

const routes: Record<string, { status: number; body: unknown }> = {
	[`/api/renown/cosmetics/player/${ADA}`]: {
		body: {
			equipped: { title: title?.id },
			inGame: {},
			steamId: ADA,
			weapons: {},
		},
		status: 200,
	},
	[`/api/renown/levels/player/${ADA}`]: { body: levels, status: 200 },
	[`/api/renown/showcase/player/${ADA}`]: {
		body: {
			slots: [
				"mastery:soldier:3",
				`coin:${coin?.id}:3`,
				"boss:halloween-horsemann",
				"nonsense",
			],
			steamId: ADA,
		},
		status: 200,
	},
	[`/api/renown/stats/player/${ADA}`]: {
		body: {
			career: { kills: 40, note: "not a number" },
			displayName: "Example Ada",
			season: {},
			seasonNumber: 4,
			steamId: ADA,
			updatedAt: "2026-12-01T00:00:00.000Z",
		},
		status: 200,
	},
};

const api: ApiReader = async (path) =>
	routes[path] ?? { body: { error: "Not found" }, status: 404 };
const down: ApiReader = async () => ({ body: null, status: 503 });
const standingOf: StandingReader = async (steamId) =>
	steamId === ADA ? standing : null;

describe("readMerc", () => {
	test("a merc with a standing is known by their name; anyone else is not", async () => {
		expect(await readMerc(standingOf, ADA)).toEqual(merc);
		expect(await readMerc(standingOf, "76561198000007999")).toBeNull();
	});
});

describe("readRank", () => {
	test("levels and places come from the standing, prestige and stars from the levels", async () => {
		expect(await readRank(api, standingOf, merc)).toEqual({
			...merc,
			careerLevel: 42,
			careerPlace: 3,
			country: "SG",
			prestige: levels.prestige,
			seasonLevel: 12,
			seasonNumber: 4,
			seasonPlace: null,
			starTitle: "Example star",
			stars: 2,
		});
	});

	test("off the boards, the career level comes from the career XP and the season level is 0", async () => {
		const offBoards: StandingReader = async () => ({
			...standing,
			careerLevel: null,
			seasonLevel: null,
		});
		const rank = await readRank(api, offBoards, merc);
		expect(rank?.careerLevel).toBeGreaterThan(0);
		expect(rank?.seasonLevel).toBe(0);
	});

	test("an API that does not answer gives no rank", async () => {
		expect(await readRank(down, standingOf, merc)).toBeNull();
	});
});

describe("readProfile", () => {
	test("titles, the worn title, the showcase and the career stats", async () => {
		const profile = await readProfile(api, standingOf, merc);
		expect(profile?.titles).toEqual(["Example title"]);
		expect(profile?.equippedTitle).toBe(title?.name ?? null);
		expect(profile?.showcase).toEqual([
			{ label: "Soldier mastery, rank 3" },
			{ label: `Australium coin: ${coin?.name}` },
			{ label: "Boss defeated: Horseless Headless Horsemann" },
		]);
		expect(profile?.stats).toEqual({ kills: 40 });
		expect(profile?.country).toBe("SG");
	});

	test("an API that does not answer gives no profile", async () => {
		expect(await readProfile(down, standingOf, merc)).toBeNull();
	});
});

describe("readStats", () => {
	test("the career sheet, numbers only", async () => {
		expect(await readStats(api, merc)).toEqual({
			...merc,
			stats: { kills: 40 },
		});
	});

	test("a merc who never played has no stats yet, which is not an outage", async () => {
		const fresh: ApiReader = async () => ({
			body: { career: {}, season: {}, steamId: ADA, updatedAt: null },
			status: 200,
		});
		expect(await readStats(fresh, merc)).toEqual({ ...merc, stats: null });
		expect(await readStats(down, merc)).toBeNull();
	});
});

describe("readClassLine", () => {
	test("the class's level, time, stats and best three weapons", async () => {
		const line = await readClassLine(api, merc, "soldier");
		expect(line).toMatchObject({
			classId: "soldier",
			level: 7,
			maxed: false,
			seconds: 3600,
		});
		expect(line?.stats).toEqual({ damage: 5000, kills: 40 });
		expect(line?.weapons.map((weapon) => weapon.id)).toEqual([
			"rocket_launcher",
			"shotgun",
			"shovel",
		]);
	});

	test("a class not played yet is level 1 with nothing on it", async () => {
		const line = await readClassLine(api, merc, "medic");
		expect(line).toMatchObject({
			level: 1,
			seconds: 0,
			stats: {},
			weapons: [],
		});
	});
});

describe("showcaseLabel", () => {
	test("each kind of key reads as a line; a key that is not one reads as nothing", () => {
		expect(showcaseLabel("collector:5")).toBe("Collector level 5");
		expect(showcaseLabel("service:2")).toBe("Years of Service: 2");
		expect(showcaseLabel("medal:Killfeed Regular")).toBe("Killfeed Regular");
		expect(showcaseLabel("stamp:mvm_example")).toBe("Map stamp: Example");
		expect(showcaseLabel("coin:x:9")).toBeNull();
	});
});
