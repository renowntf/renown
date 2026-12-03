import { describe, expect, test } from "bun:test";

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
			source: { kind: "metal", scrap: 36 },
		});
		expect(item).toMatchObject({
			alsoEarned: { how: "A season pass reward" },
			color: "#64FF0A",
			kind: "sheen",
			sheen: 4,
			source: { kind: "metal", scrap: 36 },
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
			name: "Australium Tomislav",
			quality: "strange",
			source: { kind: "metal", scrap: 135 },
			weapon: "tomislav",
		});
		expect(item).toMatchObject({
			alsoEarned: { how: "Master the Tomislav (weapon mastery Rank V)" },
			classes: ["heavy"],
			kind: "australium",
			quality: "strange",
			weapon: "tomislav",
		});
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
