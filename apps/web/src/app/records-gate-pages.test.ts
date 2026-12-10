import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { isRecordsPath } from "@renown/game-data";

import {
	type BoardApiState,
	boardApi,
	EMPTY_BOARDS,
} from "@/lib/board-api-fake";
import { forgetRecordsGate } from "@/lib/records-gate";

import type * as LlmsModule from "./llms.txt/route";
import type * as ManifestModule from "./manifest";
import type * as GateRouteModule from "./records-open.json/route";
import type * as SitemapModule from "./sitemap";

// The sitemap, llms.txt, the installed app's shortcuts and records-open.json
// name a board page only while it is open: with zero rows none, with one row
// of a kind only the pages that kind fills, and a map or a mission only once
// it has a run or a time of its own.

let sitemap: typeof SitemapModule.default;
let manifest: typeof ManifestModule.default;
let llms: typeof LlmsModule.GET;
let gateRoute: typeof GateRouteModule.GET;

const realFetch = globalThis.fetch;
const BOARD_ADDRESS = /renown\.tf\/(stats|records)/;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://api.test";
	sitemap = (await import("./sitemap")).default;
	manifest = (await import("./manifest")).default;
	llms = (await import("./llms.txt/route")).GET;
	gateRoute = (await import("./records-open.json/route")).GET;
});

afterEach(() => {
	globalThis.fetch = realFetch;
	forgetRecordsGate();
});

function apiWith(state: BoardApiState) {
	forgetRecordsGate();
	globalThis.fetch = boardApi(state).fetchApi as typeof fetch;
}

const ONE_MAP: BoardApiState = {
	...EMPTY_BOARDS,
	kinds: ["runs"],
	maps: ["mvm_mannworks"],
};
const ONE_TIME: BoardApiState = {
	...EMPTY_BOARDS,
	kinds: ["timer"],
	missions: ["mvm_mannworks_advanced"],
};

const boardPaths = (urls: readonly string[]) =>
	urls
		.map((url) => new URL(url).pathname)
		.filter((path) => isRecordsPath(path));

async function sitemapPaths(state: BoardApiState) {
	apiWith(state);
	return boardPaths((await sitemap()).map((entry) => entry.url));
}

describe("the sitemap", () => {
	test("zero rows: no board page", async () => {
		const closed = await sitemapPaths(EMPTY_BOARDS);
		expect(closed).toEqual([]);
		apiWith(EMPTY_BOARDS);
		expect((await sitemap()).length).toBeGreaterThan(5);
	});

	test("one run: Records, the maps and that one map", async () => {
		expect(await sitemapPaths(ONE_MAP)).toEqual([
			"/records",
			"/records/map",
			"/records/map/mvm_mannworks",
		]);
	});

	test("one time: Records, that one mission and its record run", async () => {
		expect(await sitemapPaths(ONE_TIME)).toEqual([
			"/records",
			"/records/mvm_mannworks_advanced",
			"/records/run/srv%3Ar0",
		]);
	});
});

describe("llms.txt", () => {
	test("zero rows: no Records part", async () => {
		apiWith(EMPTY_BOARDS);
		const text = await (await llms()).text();
		expect(text).not.toContain("## Records");
		expect(text).not.toMatch(BOARD_ADDRESS);
	});

	test("one run: the open pages and that one map", async () => {
		apiWith(ONE_MAP);
		const text = await (await llms()).text();
		expect(text).toContain("## Records");
		expect(text).toContain("/records/map/mvm_mannworks)");
		expect(text).not.toContain("/records/map/mvm_decoy");
	});
});

describe("the app shortcuts and records-open.json", () => {
	test("zero rows: no Records shortcut, every page closed", async () => {
		apiWith(EMPTY_BOARDS);
		const shortcuts = (await manifest()).shortcuts?.map((entry) => entry.url);
		expect(shortcuts).not.toContain("/records");
		apiWith(EMPTY_BOARDS);
		const answer = await (await gateRoute()).json();
		expect(answer.open).toBe(false);
		expect(answer.pages.stats).toBe(false);
		expect(answer.pages.records).toBe(false);
	});

	test("one row: the shortcut and the pages that row fills", async () => {
		apiWith(ONE_MAP);
		expect((await manifest()).shortcuts?.map((entry) => entry.url)).toContain(
			"/records"
		);
		apiWith({ ...EMPTY_BOARDS, kinds: ["leaderboards"] });
		const response = await gateRoute();
		const answer = await response.json();
		expect(answer.open).toBe(true);
		expect(answer.pages.stats).toBe(true);
		expect(answer.pages.records).toBe(false);
		expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
	});
});
