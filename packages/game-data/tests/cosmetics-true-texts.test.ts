import { describe, expect, test } from "bun:test";

import {
	BATTLE_PASS_THEME_IDS,
	BIRTHDAY_KEEPSAKES,
	COSMETIC_CATALOG,
	cosmeticItem,
	DEFAULT_TRADE_RULES,
	parseTradeGoods,
	passForSeason,
	rulesAllow,
	silentNoisemaker,
	tradableToday,
	tradeItemOf,
	tradeStackWords,
} from "../src/index";

// An item says only what it does. renown#672: no Noise Maker has a sound, so
// none promises one and none is sold or traded. renown#673: hats and unusual
// effects show on the site only, no plugin puts them on a merc.

const IN_THE_SERVER = /\b(server|in game|in-game)\b/i;
const PROMISES_A_SOUND = /\b(plays|hears?|squad)\b/i;

const PASS_REWARDS = BATTLE_PASS_THEME_IDS.flatMap(
	(theme) =>
		passForSeason(
			{ id: "season-4", number: 4, startDate: "2026-12-01", theme: "auto" },
			{ theme }
		).rewards
);

/** What the catalog and every pass say about the items of a kind. */
function textsOf(kind: string): string[] {
	return [
		...COSMETIC_CATALOG.filter((item) => item.kind === kind).map(
			(item) => item.blurb
		),
		...PASS_REWARDS.filter((reward) => reward.kind === kind).map(
			(reward) => reward.detail
		),
	];
}

test("no hat and no unusual effect says it is worn in the server", () => {
	for (const kind of ["hat", "unusual"]) {
		const texts = textsOf(kind);
		expect(texts.length).toBeGreaterThan(0);
		expect(texts.filter((text) => IN_THE_SERVER.test(text))).toEqual([]);
	}
});

describe("a Noise Maker without a sound", () => {
	const silent = COSMETIC_CATALOG.filter(silentNoisemaker);
	const [one] = silent;
	if (!one) {
		throw new Error("Every Noise Maker has a sound: these tests can go");
	}

	test("is a Noise Maker, and only one with no sound", () => {
		expect(silentNoisemaker({ kind: "noisemaker" })).toBe(true);
		expect(silentNoisemaker({ kind: "noisemaker", sound: "gong" })).toBe(false);
		expect(silentNoisemaker({ kind: "hat" })).toBe(false);
	});

	test("promises no sound, in the catalog, a pass or a birthday crate", () => {
		const texts = [
			...silent.map((item) => item.blurb),
			...PASS_REWARDS.filter((reward) => {
				const item = cosmeticItem(reward.cosmeticId);
				return (
					reward.kind === "noisemaker" && (!item || silentNoisemaker(item))
				);
			}).map((reward) => reward.detail),
			...BIRTHDAY_KEEPSAKES.filter((gift) => gift.kind === "sound").map(
				(gift) => gift.what
			),
		];
		expect(texts.length).toBeGreaterThan(silent.length);
		expect(texts.filter((text) => PROMISES_A_SOUND.test(text))).toEqual([]);
	});

	test("does not trade, and an old trade with one still reads", () => {
		const id = tradeItemOf(one.id);
		expect(tradableToday(DEFAULT_TRADE_RULES, id)).toBe(false);
		expect(parseTradeGoods(id)).toEqual({ item: one, kind: "item" });
		expect(tradeStackWords({ count: 1, itemId: id })).toBe(one.name);
	});

	test("trades again once it has its sound", () => {
		const item = { ...one, sound: "gong" };
		expect(rulesAllow(DEFAULT_TRADE_RULES, { item, kind: "item" })).toBe(true);
	});
});
