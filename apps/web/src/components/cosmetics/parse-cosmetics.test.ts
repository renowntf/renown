import { describe, expect, test } from "bun:test";
import {
	BIRTHDAY_KEEPSAKES,
	CAKE_WHOLE_NAMEPLATE,
	COSMETIC_CATALOG,
	cosmeticItem,
} from "@renown/game-data";

import {
	parseItem,
	parseLoadout,
	parseMe,
	parseMeUpdate,
} from "./parse-cosmetics";
import { isWorn, wearsItem, wornId } from "./types";

// Example data only: the item shapes follow the API's catalog answer
// (GET /api/renown/cosmetics).

describe("the Australium weapons a merc took off", () => {
	const GOLD = { id: "australium-knife", kind: "australium" } as const;
	const OTHER = { id: "australium-ambassador", kind: "australium" } as const;

	test("an owned one is worn until it is in the list", () => {
		const me = parseMe({
			bars: 3,
			equipped: {},
			owned: [GOLD.id, OTHER.id],
			weaponsOff: [OTHER.id],
		});
		if (!me) {
			throw new Error("The answer did not parse");
		}
		expect(wearsItem(me, GOLD)).toBe(true);
		expect(wearsItem(me, OTHER)).toBe(false);
		expect(wearsItem(me, { ...GOLD, id: "australium-smg" })).toBe(false);
	});

	test("an answer without the list takes nothing off", () => {
		expect(parseMe({ bars: 0, owned: [GOLD.id] })?.weaponsOff).toEqual([]);
		// An update that does not carry it leaves the kept list alone.
		expect(parseMeUpdate({ bars: 1 })).toEqual({ bars: 1 });
		expect(parseMeUpdate({ weaponsOff: [] })).toEqual({ weaponsOff: [] });
	});

	test("a slot item is worn by its slot", () => {
		const me = {
			equipped: { sheen: "sheen-hot-rod" },
			owned: ["sheen-hot-rod", "sheen-mean-green"],
			weaponsOff: [],
		};
		expect(wearsItem(me, { id: "sheen-hot-rod", kind: "sheen" })).toBe(true);
		expect(wearsItem(me, { id: "sheen-mean-green", kind: "sheen" })).toBe(
			false
		);
	});
});

describe("the sheens a merc picked for one weapon", () => {
	test("they are read by weapon; an answer without them has none", () => {
		const me = parseMe({
			bars: 3,
			owned: ["sheen-hot-rod"],
			weaponSheens: { knife: null, scattergun: "sheen-hot-rod", shovel: 7 },
		});
		expect(me?.weaponSheens).toEqual({ scattergun: "sheen-hot-rod" });
		expect(parseMe({ bars: 0, owned: [] })?.weaponSheens).toEqual({});
	});

	test("an update carries them only when the answer does", () => {
		expect(parseMeUpdate({ bars: 1 })).toEqual({ bars: 1 });
		expect(parseMeUpdate({ weaponSheens: {} })).toEqual({ weaponSheens: {} });
		expect(parseMeUpdate({ bars: 1, weaponSheens: ["sheen-hot-rod"] })).toEqual(
			{ bars: 1 }
		);
	});
});

describe("the words on a custom title", () => {
	const WORDS = "Robot Repairman";

	test("they come with the look and with the merc's own answer", () => {
		const equipped = { title: "title-custom", titleText: WORDS };
		expect(parseLoadout(equipped)).toEqual(equipped);
		expect(parseMe({ bars: 0, equipped, owned: [], titleText: WORDS })).toEqual(
			expect.objectContaining({ equipped, titleText: WORDS })
		);
		// A mute took them away.
		expect(parseMeUpdate({ titleText: null })).toEqual({ titleText: null });
	});

	test("anything that is not text is left out", () => {
		expect(parseLoadout({ title: "title-custom", titleText: [7] })).toEqual({
			title: "title-custom",
		});
		expect(parseMeUpdate({ bars: 1, titleText: 7 })).toEqual({ bars: 1 });
	});
});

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

describe("birthday keepsakes in the catalog", () => {
	test("each look is drawn as itself, never as another one", () => {
		const looks = [...BIRTHDAY_KEEPSAKES, CAKE_WHOLE_NAMEPLATE]
			.map((gift) => parseItem(cosmeticItem(gift.id))?.effect as string)
			.filter(Boolean);
		expect(looks).toEqual(["birthday-balloons", "confetti", "cake-day"]);
	});
});

describe("a two-colour paint", () => {
	const paint = { color: "#b8383b", id: "paint-x", kind: "paint", name: "X" };

	test("its second colour is read; an answer without one has none", () => {
		expect(parseItem({ ...paint, color2: "#4c6b22" })?.color2).toBe("#4c6b22");
		expect(parseItem(paint)).not.toHaveProperty("color2");
	});

	test("anything but a hex colour is left out", () => {
		for (const color2 of ["team", "4c6b22", "green", "", null, 5]) {
			expect(parseItem({ ...paint, color2 })).not.toHaveProperty("color2");
		}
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
