import { describe, expect, test } from "bun:test";

import { SPELL_SHOP_IN_GAME_LINE, SPELL_SHOP_ITEMS } from "../src/index";
import { defined, numbers, pluginSource, texts } from "./plugin-source";

// The game server sells spell imprints from its own copy of the spell shop
// (spellshop.inc), because SourcePawn cannot read this package. The website
// shows SPELL_SHOP_ITEMS with their prices and, while it does not sell them
// itself, sends the merc to the plugin's menu. These tests read the plugin
// source and fail when a price, an id, a name or the menu item drifts.

const common = pluginSource("common.inc");
const menu = pluginSource("menu.inc");
const shop = pluginSource("spellshop.inc");
const ui = pluginSource("ui.inc");

const ARMORY_ITEM = /menu\.AddItem\("armory", "([^"]+)"\);/;
const ARMORY_OPENS_SHOP =
	/StrEqual\(info, "armory"\)\)\s*\{\s*ShowRenownArmoryMenu\(client, 0\);/;

describe("the plugin's spell shop matches SPELL_SHOP_ITEMS", () => {
	test("one plugin slot per item", () => {
		expect(Number(defined(common, "RENOWN_MAX_SPELL_SHOP_ITEMS"))).toBe(
			SPELL_SHOP_ITEMS.length
		);
	});

	test("the prices the plugin charges, in the same order", () => {
		expect(numbers(shop, "g_RenownShopCosts")).toEqual(
			SPELL_SHOP_ITEMS.map((item) => item.costSpellShards)
		);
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

describe("the Store's in-game line names the plugin's menu", () => {
	test("!renown opens the menu that has the Free armory item", () => {
		expect(ui).toContain('RegConsoleCmd("sm_renown", CommandRenownMenu');
		const armory = menu.match(ARMORY_ITEM);
		expect(armory?.[1]).toBe("Free armory");
		expect(SPELL_SHOP_IN_GAME_LINE).toBe(
			`Buy in game: !renown > ${armory?.[1]}`
		);
	});

	test("the Free armory item opens the spell shop", () => {
		expect(menu).toMatch(ARMORY_OPENS_SHOP);
	});
});
