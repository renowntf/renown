import { beforeAll, expect, test } from "bun:test";

import type { cartSteamStep as CartSteamStep } from "./store-cart-dialog";

// The cart's way on for a merc without Steam: a button that goes there, in
// the place of a pay button that cannot be pressed.

let cartSteamStep: typeof CartSteamStep;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ cartSteamStep } = await import("./store-cart-dialog"));
}, 30_000);

test("the cart offers the Steam step that is missing, and only that", () => {
	expect(cartSteamStep(false, "ready")?.label).toBe("Sign in with Steam");
	expect(cartSteamStep(true, "steam")?.label).toBe("Connect Steam");
	expect(cartSteamStep(true, "ready")).toBeNull();
	expect(cartSteamStep(true, "loading")).toBeNull();
});
