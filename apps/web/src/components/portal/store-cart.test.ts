import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import type { CosmeticItem } from "../cosmetics/types";
import {
	CART_LIMIT,
	cartFor,
	cartGoods,
	cartHold,
	cartOwner,
	cartRefusal,
	cartTotal,
	changeCart,
	parseCart,
	withItem,
	withoutItem,
} from "./store-cart";
import { cosmeticGoods } from "./store-goods";

// The cart one browser keeps: whose it is, and what a stored text reads as.
// Made-up ids only.

const ONE = "76561190000000001";
const TWO = "76561190000000002";

describe("a stored cart", () => {
	test("keeps its items and the merc who filled it", () => {
		const cart = { ids: ["hat-a", "hat-b"], owner: ONE };
		expect(parseCart(JSON.stringify(cart))).toEqual(cart);
	});

	test("a plain list, from before carts had an owner, is still a cart", () => {
		expect(parseCart('["hat-a","hat-a","",7]')).toEqual({
			ids: ["hat-a"],
			owner: null,
		});
	});

	test("anything else is empty, and a cart has a lid", () => {
		for (const raw of [null, "", "{", "7", "null", '{"ids":"hat-a"}']) {
			expect(parseCart(raw).ids).toEqual([]);
		}
		const many = Array.from({ length: CART_LIMIT + 5 }, (_, at) => `hat-${at}`);
		expect(parseCart(JSON.stringify(many)).ids).toHaveLength(CART_LIMIT);
	});
});

describe("whose cart it is", () => {
	const ids = ["hat-a"];

	test("a merc finds their own cart, and nobody else's", () => {
		expect(cartFor({ ids, owner: ONE }, ONE)).toEqual(ids);
		expect(cartFor({ ids, owner: ONE }, TWO)).toEqual([]);
		expect(cartFor({ ids, owner: ONE }, null)).toEqual([]);
	});

	test("a cart filled before signing in comes along", () => {
		expect(cartFor({ ids, owner: null }, null)).toEqual(ids);
		expect(cartFor({ ids, owner: null }, ONE)).toEqual(ids);
	});
});

describe("a signed-in merc whose Steam ID is not known yet", () => {
	const signedIn = {
		authenticated: true,
		meState: "loading",
		pending: false,
		steamId: null,
	} as const;

	test("is no visitor: the cart waits, and says so", () => {
		const owner = cartOwner(signedIn);
		expect(owner).toBeUndefined();
		expect(cartFor({ ids: ["hat-a"], owner: ONE }, owner)).toEqual([]);
		expect(cartHold(owner, true)).toBe("Your cart is still opening");
		expect(cartHold(owner, false)).toBe("Your cart did not open");
	});

	test("nor is anybody while the session is not known", () => {
		const page = { ...signedIn, authenticated: false };
		expect(cartOwner({ ...page, pending: true })).toBeUndefined();
		expect(cartOwner(page)).toBeNull();
	});

	test("without Steam there is no ID to wait for", () => {
		expect(cartOwner({ ...signedIn, meState: "steam" })).toBeNull();
		expect(cartHold(null, false)).toBeNull();
	});

	test("with the ID known the cart is theirs, even with the wallet down", () => {
		expect(cartOwner({ ...signedIn, meState: "down", steamId: ONE })).toBe(ONE);
	});
});

describe("the cart on the device", () => {
	const was = Object.getOwnPropertyDescriptor(globalThis, "window");
	let stored: string | null = null;

	beforeAll(() => {
		Object.defineProperty(globalThis, "window", {
			configurable: true,
			value: {
				localStorage: {
					getItem: () => stored,
					setItem: (_key: string, value: string) => {
						stored = value;
					},
				},
			},
			writable: true,
		});
	});

	afterAll(() => {
		if (was) {
			Object.defineProperty(globalThis, "window", was);
		} else {
			Reflect.deleteProperty(globalThis, "window");
		}
	});

	test("is not written over while nobody knows whose it is", () => {
		stored = JSON.stringify({ ids: ["hat-a"], owner: ONE });
		changeCart(undefined, (ids) => withItem(ids, "hat-b"));
		expect(parseCart(stored)).toEqual({ ids: ["hat-a"], owner: ONE });
		changeCart(ONE, (ids) => withItem(ids, "hat-b"));
		expect(parseCart(stored)).toEqual({ ids: ["hat-a", "hat-b"], owner: ONE });
	});

	test("stays when another merc takes out what is not in it", () => {
		stored = JSON.stringify({ ids: ["hat-a"], owner: ONE });
		changeCart(TWO, (ids) => withoutItem(ids, "hat-a"));
		expect(parseCart(stored)).toEqual({ ids: ["hat-a"], owner: ONE });
	});
});

describe("a full cart", () => {
	const full = Array.from({ length: CART_LIMIT }, (_, at) => `hat-${at}`);

	test("says that it is full, and takes nothing more", () => {
		expect(cartRefusal(null, CART_LIMIT)).toBe("Your cart is full (40 items)");
		expect(cartRefusal(null, CART_LIMIT - 1)).toBeNull();
		expect(withItem(full, "hat-new")).toEqual(full);
	});

	test("items the store no longer shows make room", () => {
		const shown = full.slice(1);
		expect(withItem(full, "hat-new", shown)).toEqual([...shown, "hat-new"]);
	});
});

describe("what a cart buys", () => {
	const item = (id: string, kind: CosmeticItem["kind"], sound?: string) =>
		({
			blurb: "",
			id,
			kind,
			name: id,
			quality: "unique",
			sound,
			source: { bars: 9, kind: "bars" },
		}) satisfies CosmeticItem;

	test("a Noise Maker kept from before is not in it, nor in its price (renown#672)", () => {
		const goods = cosmeticGoods(
			[item("hat-a", "hat"), item("noisemaker-a", "noisemaker")],
			"season-1"
		);
		const inCart = cartGoods(["noisemaker-a", "hat-a"], goods);
		expect(inCart.map((good) => good.id)).toEqual(["hat-a"]);
		expect(cartTotal(inCart)).toBe(9);
	});

	test("one with a sound is sold like any item", () => {
		const goods = cosmeticGoods(
			[item("noisemaker-b", "noisemaker", "example-sound")],
			"season-1"
		);
		expect(cartTotal(cartGoods(["noisemaker-b"], goods))).toBe(9);
	});
});
