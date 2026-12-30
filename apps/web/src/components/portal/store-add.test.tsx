import { beforeAll, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { AddToCart as AddToCartType } from "./store-add";
import type { EmptyCartActs as EmptyCartActsType } from "./store-cart-dialog";

// Add to cart and an empty cart never stand there without a word on why.

let AddToCart: typeof AddToCartType;
let EmptyCartActs: typeof EmptyCartActsType;
const nothing = () => undefined;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ AddToCart } = await import("./store-add"));
	({ EmptyCartActs } = await import("./store-cart-dialog"));
}, 30_000);

function button(refusal: string | null, onRetry: (() => void) | null = null) {
	return renderToStaticMarkup(
		<AddToCart onAdd={nothing} onRetry={onRetry} refusal={refusal} />
	);
}

describe("Add to cart", () => {
	test("is on while the cart has room", () => {
		expect(button(null)).toContain("Add to cart");
		expect(button(null)).not.toContain("disabled");
	});

	test("is off with the reason beside it", () => {
		const html = button("Your cart is full (40 items)");
		expect(html).toContain("Your cart is full (40 items)");
		expect(html).toContain('aria-describedby="mc-add-why"');
		expect(html).toContain("disabled");
	});

	test("gives way to Try again when the cart did not open", () => {
		const html = button("Your cart did not open", nothing);
		expect(html).toContain("Your cart did not open");
		expect(html).toContain("Try again");
		expect(html).not.toContain("disabled");
	});
});

describe("a cart with nothing on show", () => {
	test("offers Try again when it did not open", () => {
		const html = renderToStaticMarkup(
			<EmptyCartActs
				hold="Your cart did not open"
				onRetry={nothing}
				onShop={nothing}
			/>
		);
		expect(html).toContain("Try again");
	});

	test("offers the shelves when it is empty", () => {
		const html = renderToStaticMarkup(
			<EmptyCartActs hold={null} onRetry={null} onShop={nothing} />
		);
		expect(html).toContain("Start shopping");
	});
});
