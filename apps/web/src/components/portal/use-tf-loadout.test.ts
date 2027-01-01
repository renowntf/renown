import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";

import type {
	askTfLoadout as askTfLoadoutType,
	parseSeenInGame as parseSeenInGameType,
} from "./use-tf-loadout";
import type { tfLoadoutOf as tfLoadoutOfType } from "./use-tf-loadouts";

// Refresh on the Loadout brings the merc's TF2 taunts too: those come with
// their cosmetics (/cosmetics/me), which are asked for only every 30 seconds
// otherwise. Made-up answers only.

const MINE = "/api/renown/cosmetics/me";
const realFetch = globalThis.fetch;
let askTfLoadout: typeof askTfLoadoutType;
let parseSeenInGame: typeof parseSeenInGameType;
let tfLoadoutOf: typeof tfLoadoutOfType;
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
	({ askTfLoadout, parseSeenInGame } = await import("./use-tf-loadout"));
	({ tfLoadoutOf } = await import("./use-tf-loadouts"));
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

test("the classes seen in game are read, and nothing malformed", () => {
	const at = "2026-01-01T12:00:00.000Z";
	expect(
		parseSeenInGame({
			seenInGame: { heavy: "soon", nobody: at, scout: 5, soldier: at },
		})
	).toEqual({ soldier: at });
	for (const answer of [null, {}, { seenInGame: null }, { seenInGame: "x" }]) {
		expect(parseSeenInGame(answer)).toEqual({});
	}
});

describe("the squad's gear on the other screens", () => {
	const theirs = "/api/renown/loadout/player/merc-two";

	test("is asked for once, again after a failed look and after your Refresh", async () => {
		up = false;
		await tfLoadoutOf("merc-two");
		up = true;
		await tfLoadoutOf("merc-two");
		await tfLoadoutOf("merc-two");
		expect(asked).toEqual([theirs, theirs]);

		await askTfLoadout(undefined, true);
		await settle();
		asked = [];
		await tfLoadoutOf("merc-two");
		expect(asked).toEqual([theirs]);
	});
});
