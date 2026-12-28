import { describe, expect, test } from "bun:test";
import { COSMETIC_CATALOG } from "@renown/game-data";

import { parseItem, parseLoadout } from "./parse-cosmetics";
import { isWorn, wornId } from "./types";

// Example data only: the item shapes follow the API's catalog answer
// (GET /api/renown/cosmetics).

describe("weapon looks in the catalog", () => {
	test("a killstreak sheen keeps its number, colour and play rule", () => {
		const item = parseItem({
			alsoEarned: { how: "A season pass reward" },
			blurb: "Your weapons glint this colour.",
			color: "#64FF0A",
			id: "sheen-mean-green",
			kind: "sheen",
			name: "Killstreak Sheen: Mean Green",
			quality: "unique",
			sheen: 4,
			source: { bars: 36, kind: "bars" },
		});
		expect(item).toMatchObject({
			alsoEarned: { how: "A season pass reward" },
			color: "#64FF0A",
			kind: "sheen",
			sheen: 4,
			source: { bars: 36, kind: "bars" },
		});
	});

	test("a sheen number TF2 does not have is dropped", () => {
		const item = parseItem({
			id: "sheen-odd",
			kind: "sheen",
			name: "Odd sheen",
			sheen: 9,
		});
		expect(item?.sheen).toBeUndefined();
	});

	test("an Australium weapon keeps its weapon, classes and mastery rule", () => {
		const item = parseItem({
			alsoEarned: { how: "Master the Tomislav (weapon mastery Rank V)" },
			classes: ["heavy"],
			id: "australium-tomislav",
			image: "/assets/renown/cosmetics/australium/tomislav.webp",
			kind: "australium",
			limit: "Does not turn gold: a war-painted Tomislav.",
			name: "Australium Tomislav",
			quality: "strange",
			source: { bars: 135, kind: "bars" },
			weapon: "tomislav",
		});
		expect(item).toMatchObject({
			alsoEarned: { how: "Master the Tomislav (weapon mastery Rank V)" },
			classes: ["heavy"],
			kind: "australium",
			limit: "Does not turn gold: a war-painted Tomislav.",
			quality: "strange",
			weapon: "tomislav",
		});
	});
});

describe("season pass looks in the catalog", () => {
	test("each one is drawn as itself, never as another look", () => {
		const drawn = COSMETIC_CATALOG.filter(
			(item) => item.id.startsWith("pass-") && item.effect
		);
		expect(drawn.length).toBeGreaterThan(5);
		expect(drawn.map((item) => parseItem(item)?.effect as string)).toEqual(
			drawn.map((item) => item.effect as string)
		);
	});
});

describe("a loadout has no Australium slot", () => {
	test("an australium key in a loadout is left out; the sheen stays", () => {
		const loadout = parseLoadout({
			australium: "australium-tomislav",
			sheen: "sheen-hot-rod",
		});
		expect(loadout).toEqual({ sheen: "sheen-hot-rod" });
	});

	test("an Australium weapon is never worn in a slot", () => {
		const loadout = { sheen: "sheen-hot-rod" };
		expect(wornId(loadout, "australium")).toBeUndefined();
		expect(wornId(loadout, "sheen")).toBe("sheen-hot-rod");
		expect(
			isWorn(loadout, { id: "australium-tomislav", kind: "australium" })
		).toBe(false);
		expect(isWorn(loadout, { id: "sheen-hot-rod", kind: "sheen" })).toBe(true);
	});
});
