import { describe, expect, test } from "bun:test";

import {
	SHARDS_PER_BAR,
	SPELL_SHOP_IN_GAME_LINE,
	SPELL_SHOP_ITEMS,
} from "../src/index";
import { defined, numbers, pluginSource, texts } from "./plugin-source";

// The game server sells spell imprints from its own copy of the spell shop
// (spellshop.inc), because SourcePawn cannot read this package. The website
// shows SPELL_SHOP_ITEMS with their prices and, while it does not sell them
// itself, sends the merc to the plugin's menu. These tests read the plugin
// source and fail when a price, an id, a name or the menu item drifts.

const common = pluginSource("common.inc");
const menu = pluginSource("menu.inc");
const shopGroup = pluginSource("menu_hub.inc");
const shop = pluginSource("spellshop.inc");
const ui = pluginSource("ui.inc");

const ARMORY_ITEM = /AddRenownGroupItem\(menu, RenownScreen_Armory, "([^"]+)",/;
const ARMORY_OPENS_SHOP =
	/case RenownScreen_Armory: ShowRenownArmoryMenu\(client, 0\);/;
const ARMORY_WORDS = /"(armory\|[^"]*)"/;

describe("the plugin's spell shop matches SPELL_SHOP_ITEMS", () => {
	test("one plugin slot per item", () => {
		expect(Number(defined(common, "RENOWN_MAX_SPELL_SHOP_ITEMS"))).toBe(
			SPELL_SHOP_ITEMS.length
		);
	});

	test("the prices the plugin charges, in the same order", () => {
		expect(numbers(shop, "g_RenownShopCosts")).toEqual(
			SPELL_SHOP_ITEMS.map((item) => item.costBars)
		);
	});

	test("spells cost Australium bars: the old prices over the rate", () => {
		// The second currency charged 40 to 120 for these, and it came in five
		// times as fast as bars (cosmetics/bars.ts), so a spell still takes
		// the same play time.
		const oldPrices = [40, 45, 55, 65, 60, 70, 75, 85, 120];
		expect(SPELL_SHOP_ITEMS.map((item) => item.costBars)).toEqual(
			oldPrices.map((price) => Math.round(price / SHARDS_PER_BAR))
		);
		expect(SPELL_SHOP_ITEMS.map((item) => item.costBars)).toEqual([
			8, 9, 11, 13, 12, 14, 15, 17, 24,
		]);
	});

	test("ids, names and attributes, in the same order", () => {
		expect(texts(shop, "g_RenownShopIds")).toEqual(
			SPELL_SHOP_ITEMS.map((item) => item.id)
		);
		expect(texts(shop, "g_RenownShopLabels")).toEqual(
			SPELL_SHOP_ITEMS.map((item) => item.label)
		);
		expect(texts(shop, "g_RenownShopAttributes")).toEqual(
			SPELL_SHOP_ITEMS.map((item) => item.attributeName)
		);
	});
});

describe("the Store's in-game line names the plugin's command", () => {
	test("!armory opens the Shop's Free armory item", () => {
		expect(ui).toContain('RegConsoleCmd("sm_armory", CommandRenownScreen');
		expect(menu.match(ARMORY_WORDS)?.[1]?.split("|")).toContain("armory");
		expect(shopGroup.match(ARMORY_ITEM)?.[1]).toBe("Free armory");
		expect(SPELL_SHOP_IN_GAME_LINE).toBe("Buy in game: !armory");
	});

	test("the Shop calls the bars store by its one name", () => {
		expect(shopGroup).toContain(
			'AddRenownGroupItem(menu, RenownScreen_Store, "Mann Co. Store",'
		);
	});

	test("the Free armory screen opens the spell shop", () => {
		expect(menu).toMatch(ARMORY_OPENS_SHOP);
	});
});
