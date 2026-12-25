import { describe, expect, test } from "bun:test";

import {
	COSMETIC_CATALOG,
	communitySeasonWindowAt,
	DEFAULT_SEASON_PARTS,
	LAUNCH_UPDATE,
	SHOP_ITEMS,
	seasonalThemeById,
	seasonDisplayLabel,
} from "../src";

// The naming rule of 8 Dec 2026: items of the launch era are named for the
// launch update, the season pass for the season in force (the season
// config's), and nothing writes a season number of its own. Ids, season keys
// and earn rules stay as they were, so saved lockers keep working.

const FOUNDRY_SEASON = /foundry season/i;

function item(id: string) {
	const found = COSMETIC_CATALOG.find((entry) => entry.id === id);
	if (!found) {
		throw new Error(`no cosmetic ${id}`);
	}
	return found;
}

describe("launch era items are named for the launch update", () => {
	test("the launch pass banners keep their ids, season and pass keys", () => {
		for (const [id, track] of [
			["banner-foundry-route", "free"],
			["banner-invasion-route", "premium"],
		] as const) {
			const banner = item(id);
			expect(banner.season).toBe("season-0");
			expect(banner.blurb).toBe(
				`${LAUNCH_UPDATE.shortName} pass banner, ${track} track.`
			);
			// A pass of the Foundry theme pays the free one too, by a grant. The
			// rules are spelled out: a matcher inside toMatchObject is written
			// into the shared catalog, and the next test file reads it there.
			const launchPass = { pass: `season-0-${track}`, type: "pass" };
			const grants = [id, `pass-foundry-${id}`].map((itemId) => ({
				itemId,
				type: "rewardGrant",
			}));
			expect(banner.source).toEqual({
				how: `${LAUNCH_UPDATE.shortName} pass, ${track} track`,
				kind: "earned",
				rule:
					track === "free"
						? { rules: [launchPass, ...grants], type: "anyOf" }
						: launchPass,
			} as typeof banner.source);
		}
	});

	test("Founding Merc keeps its id and rule, and says who earns it", () => {
		const title = item("title-founding-merc");
		expect(title.season).toBe("season-0");
		expect(title.source).toEqual({
			how: `Played or enlisted before ${LAUNCH_UPDATE.shortName} update`,
			kind: "earned",
			rule: {
				rules: [
					{ seasonNumber: 0, type: "playedSeason" },
					{ reward: "founding-merc", type: "recruitDrive" },
				],
				type: "anyOf",
			},
		});
	});
});

describe("the season is named from the season config", () => {
	test("the store's season pass keeps its id and names the season in force", () => {
		const pass = SHOP_ITEMS.find((offer) => offer.kind === "season-pass");
		expect(pass).toMatchObject({
			badge: DEFAULT_SEASON_PARTS.season.toUpperCase(),
			id: "season-pass-0",
			name: `${DEFAULT_SEASON_PARTS.season} pass`,
			slug: "season-pass-0",
		});
		expect(pass?.description).toContain(`for ${DEFAULT_SEASON_PARTS.season}:`);
	});

	test("the store calls the Foundry a theme, never a season", () => {
		const copperline = SHOP_ITEMS.find(
			(offer) => offer.id === "banner-copperline"
		);
		expect(copperline?.description).toBe(
			"A cosmetic profile banner in the Foundry theme."
		);
		for (const offer of SHOP_ITEMS) {
			expect(offer.description).not.toMatch(FOUNDRY_SEASON);
		}
	});

	test("a calendar month window is named for its month, its number kept", () => {
		const window = communitySeasonWindowAt("2026-12-10T00:00:00.000Z");
		expect(window.number).toBe(4);
		expect(window.label).toBe("Smissmas 2026");
	});

	test("the event's name follows the season part of the config's label", () => {
		const winter = seasonalThemeById("winter");
		expect(
			seasonDisplayLabel({ label: "Preseason · Autumn", number: 0 }, winter)
		).toBe("Preseason · Smissmas");
		expect(
			seasonDisplayLabel(
				{ label: "Season 2 · January 2027", number: 2 },
				winter
			)
		).toBe("Season 2 · Smissmas");
	});
});
