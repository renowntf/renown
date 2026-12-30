import { beforeAll, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { Order, OrderSheet as OrderSheetType } from "./store-cart-dialog";
import type { StoreGood } from "./store-goods";

// What the sheet says once a checkout is over. Bars are only said to be
// unspent when Mann Co. answered so. Made-up goods only.

let OrderSheet: typeof OrderSheetType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ OrderSheet } = await import("./store-cart-dialog"));
}, 30_000);

const GOOD: StoreGood = {
	bars: 3,
	blurb: "",
	classes: [],
	id: "test-hat",
	isNew: false,
	item: null,
	name: "Test Hat",
	order: 0,
	quality: null,
	taunt: null,
	type: "hat",
};

function sheet(order: Partial<Order>, left: readonly StoreGood[] = []) {
	return renderToStaticMarkup(
		<OrderSheet
			acts={null}
			left={left}
			order={{ bought: [], refused: [], unsure: [], ...order }}
		/>
	).replaceAll("&#x27;", "'");
}

describe("the order sheet", () => {
	test("bought", () => {
		const html = sheet({ bought: [GOOD] });
		expect(html).toContain("Order complete");
		expect(html).toContain("It is yours now.");
	});

	test("refused: still in the cart, nothing spent", () => {
		const html = sheet({ refused: [GOOD] }, [GOOD]);
		expect(html).toContain("Order not placed");
		expect(html).toContain("it is still in your cart");
		expect(html).toContain("No bars were spent on it");
	});

	test("refused because the merc has it by now", () => {
		const html = sheet({ refused: [GOOD] });
		expect(html).toContain("You had this already.");
		expect(html).not.toContain("still in your cart");
	});

	test("a lost answer never says that no bars were spent", () => {
		const html = sheet({ unsure: [GOOD] }, [GOOD]);
		expect(html).toContain("Order not confirmed");
		expect(html).toContain("answer got lost");
		expect(html).not.toContain("No bars were spent");
	});
});
