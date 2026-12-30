import { describe, expect, test } from "bun:test";

import { CART_LIMIT, cartFor, parseCart } from "./store-cart";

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
