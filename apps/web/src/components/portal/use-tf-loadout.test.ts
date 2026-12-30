import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";

import type { askTfLoadout as askTfLoadoutType } from "./use-tf-loadout";

// Refresh on the Loadout brings the merc's TF2 taunts too: those come with
// their cosmetics (/cosmetics/me), which are asked for only every 30 seconds
// otherwise. Made-up answers only.

const MINE = "/api/renown/cosmetics/me";
const realFetch = globalThis.fetch;
let askTfLoadout: typeof askTfLoadoutType;
let asked: string[] = [];
let up = true;

function settle(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 5));
}

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	globalThis.fetch = ((input: URL) => {
		asked.push(`${input.pathname}${input.search}`);
		return Promise.resolve(
			up
				? Response.json({ bars: 0, owned: [] })
				: Response.json({}, { status: 503 })
		);
	}) as unknown as typeof fetch;
	({ askTfLoadout } = await import("./use-tf-loadout"));
	const { reloadMyCosmetics } = await import("../cosmetics/my-cosmetics");
	// The merc's cosmetics were asked for a moment ago.
	reloadMyCosmetics();
	await settle();
}, 30_000);

beforeEach(() => {
	asked = [];
	up = true;
});

afterAll(() => {
	globalThis.fetch = realFetch;
});

describe("asking for a loadout", () => {
	test("a Refresh of your own asks for your cosmetics again after it", async () => {
		await askTfLoadout(undefined, true);
		await settle();
		expect(asked).toEqual(["/api/renown/loadout/me?refresh=1", MINE]);
	});

	test("the first look, another merc's and a failed Refresh do not", async () => {
		await askTfLoadout(undefined, false);
		await askTfLoadout("merc-one", true);
		up = false;
		await askTfLoadout(undefined, true);
		await settle();
		expect(asked).not.toContain(MINE);
		expect(asked).toHaveLength(3);
	});
});
