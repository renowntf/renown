// A decorated weapon reported by a game server keeps the war paint and wear
// of the Steam read (tf-loadout-paint.ts), so its item card still names them.

import { describe, expect, test } from "bun:test";
import type { TfWornItem } from "@renown/game-data";

import { withSteamPaint } from "./tf-loadout-paint";
import { loadoutAnswer } from "./tf-loadout-store";

const JAG: TfWornItem = { defindex: 329, position: "melee", quality: 15 };
const STEAM_JAG: TfWornItem = { ...JAG, killstreak: 2, warPaint: 161, wear: 3 };

describe("War paint on game-reported weapons", () => {
	test("the same class and position gives its paint and wear", () => {
		const [jag] = withSteamPaint([{ ...JAG, killstreak: 2 }], "engineer", {
			engineer: [STEAM_JAG],
		});
		expect(jag).toEqual({ ...JAG, killstreak: 2, warPaint: 161, wear: 3 });
	});

	test("another class's only copy counts; two different copies do not", () => {
		expect(
			withSteamPaint([JAG], "engineer", { pyro: [STEAM_JAG] })[0]?.warPaint
		).toBe(161);
		const other = { ...STEAM_JAG, warPaint: 286, wear: 4 };
		expect(
			withSteamPaint([JAG], "engineer", { pyro: [STEAM_JAG], spy: [other] })[0]
		).toEqual(JAG);
	});

	test("plain items, other weapons and a reported paint are left alone", () => {
		const plain: TfWornItem = { defindex: 329, position: "melee", quality: 6 };
		const own = { ...JAG, warPaint: 200, wear: 1 };
		const steam = { engineer: [STEAM_JAG] };
		expect(withSteamPaint([plain], "engineer", steam)).toEqual([plain]);
		expect(withSteamPaint([own], "engineer", steam)).toEqual([own]);
		const wrench: TfWornItem = { ...JAG, defindex: 197 };
		expect(withSteamPaint([wrench], "engineer", steam)).toEqual([wrench]);
	});

	test("the loadout answer shows a newer game class with the Steam paint", () => {
		const answer = loadoutAnswer(
			{
				game: {
					engineer: { at: new Date(2000), items: [{ ...JAG, killstreak: 2 }] },
				},
				lastRun: {},
				reads: {},
				steam: {
					classes: { engineer: [STEAM_JAG] },
					private: false,
					readAt: new Date(1000),
				},
			},
			{ now: 3000, own: false, steamOff: false }
		);
		expect(answer?.classes.engineer?.[0]).toEqual({
			...JAG,
			killstreak: 2,
			warPaint: 161,
			wear: 3,
		});
	});
});
