import {
	afterEach,
	beforeAll,
	describe,
	expect,
	setSystemTime,
	test,
} from "bun:test";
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
// of a kind only the pages that kind fills, and a mission only once it has a
// time of its own. The maps are game data: Records, the wall and every map
// with a mission are named from day one.

let sitemap: typeof SitemapModule.default;
let manifest: typeof ManifestModule.default;
let llms: typeof LlmsModule.GET;
let gateRoute: typeof GateRouteModule.GET;

const realFetch = globalThis.fetch;
/** A board address that is no map: the hub and the wall stand on their own. */
const BOARD_ADDRESS = /renown\.tf\/(stats|records\/(?!map)[a-z])/;
/** The pages of game data: the hub, the wall and a map. */
const MAPS = /^\/records(\/map(\/[a-z0-9_]+)?)?$/;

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
	setSystemTime();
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
	test("zero rows: the maps only, every map with a mission", async () => {
		const open = await sitemapPaths(EMPTY_BOARDS);
		expect(open.slice(0, 2)).toEqual(["/records", "/records/map"]);
		expect(open).toContain("/records/map/mvm_mannworks");
		expect(open).toContain("/records/map/mvm_decoy");
		expect(open.filter((path) => !MAPS.test(path))).toEqual([]);
		apiWith(EMPTY_BOARDS);
		expect((await sitemap()).length).toBeGreaterThan(5);
	});

	test("one run: the maps, as with none", async () => {
		expect(await sitemapPaths(ONE_MAP)).toEqual(
			await sitemapPaths(EMPTY_BOARDS)
		);
	});

	test("one time: that one mission and its record run, beside the maps", async () => {
		const open = await sitemapPaths(ONE_TIME);
		expect(open.filter((path) => !MAPS.test(path))).toEqual([
			"/records/mvm_mannworks_advanced",
			"/records/run/srv%3Ar0",
		]);
	});
});

describe("Live in the sitemap", () => {
	test("the page of every public match is listed, one match is not", async () => {
		apiWith(EMPTY_BOARDS);
		const live = (await sitemap())
			.map((entry) => new URL(entry.url).pathname)
			.filter((path) => path.startsWith("/live"));
		expect(live).toEqual(["/live"]);
	});
});

describe("the holiday event in the sitemap", () => {
	async function listsEvent(day: string) {
		setSystemTime(new Date(day));
		apiWith(EMPTY_BOARDS);
		return (await sitemap()).some((entry) => entry.url.endsWith("/event"));
	}

	test("its page is listed while Smissmas runs, and not after it", async () => {
		expect(await listsEvent("2027-01-07T23:00:00.000Z")).toBe(true);
		expect(await listsEvent("2027-01-08T00:00:00.000Z")).toBe(false);
	});
});

describe("llms.txt", () => {
	test("zero rows: Records names the maps, no board", async () => {
		apiWith(EMPTY_BOARDS);
		const text = await (await llms()).text();
		expect(text).toContain("## Records");
		expect(text).toContain("/records/map)");
		expect(text).toContain("/records/map/mvm_decoy)");
		expect(text).not.toMatch(BOARD_ADDRESS);
	});

	test("one time: the same maps, no board added", async () => {
		apiWith(ONE_TIME);
		const text = await (await llms()).text();
		expect(text).toContain("/records/map/mvm_mannworks)");
		expect(text).not.toMatch(BOARD_ADDRESS);
	});
});

describe("the app shortcuts and records-open.json", () => {
	test("zero rows: Records and the maps open, every board page closed", async () => {
		apiWith(EMPTY_BOARDS);
		const shortcuts = (await manifest()).shortcuts?.map((entry) => entry.url);
		expect(shortcuts).toContain("/records");
		apiWith(EMPTY_BOARDS);
		const answer = await (await gateRoute()).json();
		expect(answer.open).toBe(true);
		expect(answer.pages).toEqual({
			records: true,
			recordsMap: true,
			recordsMaps: true,
			recordsMission: false,
			recordsPlayer: true,
			recordsRun: false,
		});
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
		expect(answer.pages.stats).toBeUndefined();
		expect(answer.pages.records).toBe(true);
		expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
	});
});
