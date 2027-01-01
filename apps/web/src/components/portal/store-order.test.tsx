import { beforeAll, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { BuyAnswer } from "../cosmetics/my-cosmetics";
import type { OrderSheet as OrderSheetType } from "./store-cart-dialog";
import type { StoreGood } from "./store-goods";
import { type Order, placeOrder, reportOrder } from "./store-order";

// What a merc reads once a checkout is over, on the sheet or after closing it.
// Bars are only said to be unspent when Mann Co. answered so. Made-up goods
// only.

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
			order={{
				bought: [],
				reasons: new Map(),
				refused: [],
				unsure: [],
				...order,
			}}
		/>
	).replaceAll("&#x27;", "'");
}

describe("the order sheet", () => {
	test("bought", () => {
		const html = sheet({ bought: [GOOD] });
		expect(html).toContain("Order complete");
		expect(html).toContain("It is yours now. Find it in your Loadout.");
	});

	test("refused: still in the cart, nothing spent", () => {
		const html = sheet({ refused: [GOOD] }, [GOOD]);
		expect(html).toContain("Order not placed");
		expect(html).toContain("it is still in your cart");
		expect(html).toContain("No bars were spent on it");
	});

	test("refused with a reason: each reason once, over its goods", () => {
		const goods = ["a", "b", "c"].map((id) => ({
			...GOOD,
			id,
			name: `Hat ${id}`,
		}));
		const html = sheet(
			{
				reasons: new Map([
					["a", "Close your trade first."],
					["c", "Close your trade first."],
				]),
				refused: goods,
			},
			goods
		);
		expect(html).toContain(
			"Mann Co. could not complete these orders. Close your trade first. No bars were spent on them"
		);
		expect(html.split("Close your trade first.")).toHaveLength(2);
		expect(html).toContain(
			"Mann Co. could not complete this order. No bars were spent on it"
		);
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

describe("an order whose cart was closed while it paid", () => {
	const HATS = ["a", "b", "c"].map((id) => ({
		...GOOD,
		id,
		name: `Hat ${id}`,
	}));

	/** What a merc gets to see and hear of the order. */
	async function report(away: boolean, answers: readonly BuyAnswer[]) {
		const left = [...answers];
		const order = await placeOrder(
			HATS.slice(0, answers.length),
			() => Promise.resolve(left.shift() ?? "unsure"),
			() => 0,
			() => true
		);
		const shown: Order[] = [];
		const told: string[] = [];
		if (!order) {
			throw new Error("The order stopped");
		}
		reportOrder(order, {
			away,
			show: (done) => shown.push(done),
			tell: (news) => told.push(news),
		});
		return { shown, told };
	}

	test("still tells what was refused and what got lost", async () => {
		const { shown, told } = await report(true, [
			"bought",
			{ refused: null },
			"unsure",
		]);
		expect(shown).toEqual([]);
		expect(told).toHaveLength(1);
		expect(told[0]).toContain("could not complete your order for Hat b.");
		expect(told[0]).toContain("answer about Hat c got lost");
		expect(told[0]).not.toContain("Hat a");
	});

	test("a lost answer never says that no bars were spent", async () => {
		const { told } = await report(true, ["unsure"]);
		expect(told[0]).not.toContain("No bars were spent");
	});

	test("tells the reason the API gave", async () => {
		const { told } = await report(true, [
			{ refused: "Close your trade first." },
			{ refused: null },
		]);
		expect(told).toEqual([
			"Mann Co. could not complete your order for Hat a. Close your trade first. No bars were spent on it. Mann Co. could not complete your order for Hat b. No bars were spent on it.",
		]);
	});

	test("says nothing more when all was sold", async () => {
		expect((await report(true, ["bought"])).told).toEqual([]);
	});

	test("an open cart shows the order and no toast", async () => {
		const { shown, told } = await report(false, [{ refused: null }]);
		expect(shown).toHaveLength(1);
		expect(told).toEqual([]);
	});
});

test("an order stops when its merc signs out", async () => {
	const goods = ["a", "b", "c"].map((id) => ({ ...GOOD, id }));
	const asked: string[] = [];
	let session = 0;
	const order = await placeOrder(
		goods,
		(id) => {
			asked.push(id);
			if (id === "b") {
				session += 1;
			}
			return Promise.resolve("bought");
		},
		() => session,
		() => true
	);
	expect(order).toBeNull();
	expect(asked).toEqual(["a", "b"]);
});

test("a good taken out of the cart before its turn is not bought", async () => {
	const goods = ["a", "b", "c"].map((id) => ({ ...GOOD, id }));
	const cart = new Set(["a", "b", "c"]);
	const asked: string[] = [];
	const order = await placeOrder(
		goods,
		(id) => {
			asked.push(id);
			cart.delete("c");
			return Promise.resolve("bought");
		},
		() => 0,
		(good) => cart.has(good.id)
	);
	expect(asked).toEqual(["a", "b"]);
	expect(order?.bought.map((good) => good.id)).toEqual(["a", "b"]);
	expect(order?.refused).toEqual([]);
});
