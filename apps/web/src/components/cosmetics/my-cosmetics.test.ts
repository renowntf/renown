import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";

import type { buyItem as buyItemType } from "./my-cosmetics";

// How a buy ends, against an API that sells, refuses, or loses its answer on
// the way back. A made-up item id and wallet only.

let buyItem: typeof buyItemType;
let reload: () => void;
const realFetch = globalThis.fetch;

type Sale = "lost" | "lost unsold" | "refused" | "sold";
const NOT_ENOUGH = "Not enough bars";
let sale: Sale = "sold";
/** What a refused buy answers. */
let refusal: { body: unknown; status: number };
/** False while the API does not answer for the wallet. */
let walletAnswers = true;
const wallet = { bars: 10, owned: [] as string[] };
let buys = 0;

function answer(input: URL, init?: RequestInit): Promise<Response> {
	if (input.pathname.endsWith("/cosmetics/buy")) {
		buys += 1;
		const { itemId } = JSON.parse(String(init?.body)) as { itemId: string };
		if (sale === "refused") {
			return Promise.resolve(
				Response.json(refusal.body, { status: refusal.status })
			);
		}
		if (sale !== "lost unsold") {
			wallet.owned.push(itemId);
			wallet.bars -= 1;
		}
		return sale === "sold"
			? Promise.resolve(Response.json(wallet))
			: Promise.reject(new TypeError("offline"));
	}
	return walletAnswers
		? Promise.resolve(Response.json(wallet))
		: Promise.reject(new TypeError("offline"));
}

function settle(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 5));
}

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	globalThis.fetch = answer as unknown as typeof fetch;
	({ buyItem, reloadMyCosmetics: reload } = await import("./my-cosmetics"));
});

beforeEach(async () => {
	sale = "sold";
	refusal = { body: { error: NOT_ENOUGH }, status: 409 };
	walletAnswers = true;
	wallet.bars = 10;
	wallet.owned = [];
	buys = 0;
	reload();
	await settle();
});

afterAll(() => {
	globalThis.fetch = realFetch;
});

describe("buyItem", () => {
	test("sold: bought, and a second press buys nothing more", async () => {
		expect(await buyItem("test-a")).toBe("bought");
		expect(await buyItem("test-a")).toBe("bought");
		expect(buys).toBe(1);
	});

	test("refused: it says so, with the API's reason", async () => {
		sale = "refused";
		expect(await buyItem("test-b")).toEqual({ refused: NOT_ENOUGH });
		refusal = { body: { error: "Try again in a few minutes." }, status: 503 };
		expect(await buyItem("test-b")).toEqual({
			refused: "Try again in a few minutes.",
		});
	});

	test("refused with no words for a merc: no reason", async () => {
		sale = "refused";
		for (const answered of [
			{ body: { error: "Example fault" }, status: 500 },
			{ body: { error: { code: 1 } }, status: 409 },
			{ body: { error: " " }, status: 409 },
			{ body: null, status: 503 },
		]) {
			refusal = answered;
			expect(await buyItem("test-g")).toEqual({ refused: null });
		}
	});

	test("sold with the answer lost: bought, as the wallet shows", async () => {
		sale = "lost";
		expect(await buyItem("test-c")).toBe("bought");
	});

	test("never sold and no answer: refused, as the wallet shows", async () => {
		sale = "lost unsold";
		expect(await buyItem("test-d")).toEqual({ refused: null });
	});

	test("no answer and no wallet: unsure, and the next try can still buy", async () => {
		sale = "lost";
		walletAnswers = false;
		expect(await buyItem("test-e")).toBe("unsure");
		// The locker that was open stays open: a buy is still taken.
		sale = "sold";
		walletAnswers = true;
		expect(await buyItem("test-f")).toBe("bought");
	});
});
