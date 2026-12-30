import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import {
	BOARD_KIND_IDS,
	type BoardKindId,
	type BoardPlace,
	boardPlaceOf,
	NO_BOARD_KINDS,
	RECORDS_GATE_PATH,
} from "@renown/game-data";

import { type BoardApiState, boardApi, EMPTY_BOARDS } from "./board-api-fake";
import {
	boardKinds,
	boardPlaceOpen,
	forgetRecordsGate,
	hubReads,
} from "./records-gate";
import { RECORDS_CLOSED_PATH, recordsProxy } from "./records-proxy";

// The server's reader of the per-board gate: each kind from the API, each
// page open while one of its kinds has rows and, for a page of one thing,
// while that thing has rows. Kept 30 seconds; no answer is not closed. The hub
// and the maps are game data: open with zero rows, every map with a mission.

const API = "http://api.test";
const MERC = "76561198000000001";

beforeAll(() => {
	process.env.NEXT_PUBLIC_SERVER_URL = API;
});

afterEach(() => {
	forgetRecordsGate();
});

const json = (body: unknown, status = 200) =>
	Promise.resolve(Response.json(body, { status }));

function place(path: string): BoardPlace {
	const found = boardPlaceOf(path);
	if (!found) {
		throw new Error(`no board page at ${path}`);
	}
	return found;
}

function openAt(path: string, state: BoardApiState) {
	forgetRecordsGate();
	return boardPlaceOpen(place(path), 0, boardApi(state).fetchApi);
}

describe("boardKinds (server reader)", () => {
	test("each kind as the API says, from the gate address", async () => {
		const { asked, fetchApi } = boardApi({ ...EMPTY_BOARDS, kinds: ["runs"] });
		expect(await boardKinds(0, fetchApi)).toEqual({
			...NO_BOARD_KINDS,
			runs: true,
		});
		expect(asked).toEqual([RECORDS_GATE_PATH]);
	});

	test.each([
		["an error status", () => json({ kinds: { runs: true }, open: true }, 500)],
		["a garbled body", () => Promise.resolve(new Response("not json"))],
		["no answer", () => Promise.reject(new Error("offline"))],
	])("every kind closed on %s", async (_case, answer) => {
		expect(await boardKinds(0, answer)).toEqual(NO_BOARD_KINDS);
	});

	test("asks once per 30 seconds, then again", async () => {
		const state: BoardApiState = { ...EMPTY_BOARDS };
		const api = boardApi(state);
		const fetchApi = (input: URL | string) => api.fetchApi(input);
		expect((await boardKinds(0, fetchApi)).timer).toBe(false);
		const later = boardApi({ ...EMPTY_BOARDS, kinds: ["timer"] });
		expect((await boardKinds(29_999, later.fetchApi)).timer).toBe(false);
		expect(later.asked).toEqual([]);
		// The first row arrived: the next read after 30 s opens its kind.
		expect((await boardKinds(30_000, later.fetchApi)).timer).toBe(true);
		expect(later.asked).toHaveLength(1);
	});

	test("a burst shares one read still under way", async () => {
		const asked: string[] = [];
		let answer: (response: Response) => void = () => undefined;
		const fetchApi = (input: URL) => {
			asked.push(input.pathname);
			return new Promise<Response>((resolve) => {
				answer = resolve;
			});
		};
		const burst = [0, 1, 2].map((now) => boardKinds(now, fetchApi));
		answer(Response.json({ kinds: { runs: true }, open: true }));
		const kinds = await Promise.all(burst);
		expect(asked).toEqual([RECORDS_GATE_PATH]);
		expect(kinds.map((each) => each.runs)).toEqual([true, true, true]);
	});
});

describe("hubReads: the hub's first HTML", () => {
	const timer = boardApi({ ...EMPTY_BOARDS, kinds: ["timer"] });

	test("an old answer comes at once while a newer one is read", async () => {
		expect((await hubReads(0, timer.fetchApi).kinds)?.timer).toBe(true);
		const never = () => new Promise<Response>(() => undefined);
		const old = hubReads(3_600_000, never);
		expect((await old.kinds)?.timer).toBe(true);
	});

	test("the newer answer is the next visit's", async () => {
		await hubReads(0, timer.fetchApi).kinds;
		const runs = boardApi({ ...EMPTY_BOARDS, kinds: ["runs"] });
		expect((await hubReads(30_000, runs.fetchApi).kinds)?.runs).toBe(false);
		expect((await hubReads(30_001, runs.fetchApi).kinds)?.runs).toBe(true);
	});

	test("with no answer yet it waits for the first", async () => {
		const down = () => json({ error: "down" }, 503);
		expect(await hubReads(0, down).kinds).toBeUndefined();
		expect((await hubReads(5000, timer.fetchApi).kinds)?.timer).toBe(true);
	});
});

describe("boardPlaceOpen: each page, zero rows and one row", () => {
	test.each([
		"/records",
		"/records/map",
		"/records/map/mvm_mannworks",
		"/records/map/mvm_decoy",
	])("zero rows: %s stands on game data", async (path) => {
		expect(await openAt(path, EMPTY_BOARDS)).toBe(true);
	});

	test.each([
		"/records/map/no_such_map",
		"/records/mvm_mannworks_adv",
		`/records/player/${MERC}`,
		"/records/run/srv:r0",
	])("zero rows: %s is closed", async (path) => {
		expect(await openAt(path, EMPTY_BOARDS)).toBe(false);
	});

	test.each([
		...BOARD_KIND_IDS,
	])("one row of %s opens its pages of many", async (kind: BoardKindId) => {
		const state: BoardApiState = { ...EMPTY_BOARDS, kinds: [kind] };
		// Every kind has a view on Records, the old Stats boards included
		// (game-data board-views.ts).
		expect(await openAt("/records", state)).toBe(true);
	});

	test("a map page: any map with a mission, without asking the API", async () => {
		const { asked, fetchApi } = boardApi(EMPTY_BOARDS);
		const paths = [
			"/records/map/mvm_mannworks",
			"/records/map/mvm_mannworks/opengraph-image",
			"/records/map/mvm_decoy",
		];
		const open = await Promise.all(
			paths.map((path) => boardPlaceOpen(place(path), 0, fetchApi))
		);
		expect(open).toEqual(paths.map(() => true));
		expect(asked).not.toContain("/api/renown/stats/maps");
	});

	test("a mission page: a time on it", async () => {
		const state: BoardApiState = {
			...EMPTY_BOARDS,
			kinds: ["timer"],
			missions: ["mvm_mannworks_adv"],
		};
		expect(await openAt("/records/mvm_mannworks_adv", state)).toBe(true);
		expect(await openAt("/records/mvm_decoy_adv", state)).toBe(false);
	});

	test("a merc page: a timed run", async () => {
		const state: BoardApiState = {
			...EMPTY_BOARDS,
			kinds: ["timer"],
			mercs: [MERC],
		};
		expect(await openAt(`/records/player/${MERC}`, state)).toBe(true);
		expect(await openAt("/records/player/76561198000000002", state)).toBe(
			false
		);
		// Every merc on Renown has a page, timed run or none: MvM stats
		// alone, or no row at all, still open the page of a merc the API
		// lists.
		forgetRecordsGate();
		expect(
			await openAt(`/records/player/${MERC}`, {
				...state,
				kinds: ["mvmStats"],
			})
		).toBe(true);
		forgetRecordsGate();
		const { asked, fetchApi } = boardApi({ ...EMPTY_BOARDS, kinds: ["timer"] });
		expect(
			await boardPlaceOpen(place("/records/player/nobody"), 0, fetchApi)
		).toBe(false);
		// A made-up id is not even asked about.
		expect(asked).toEqual([]);
	});

	test("the hub opens without waiting for the API", async () => {
		const never = () => new Promise<Response>(() => undefined);
		expect(await boardPlaceOpen(place("/records"), 0, never)).toBe(true);
	});

	test("a run page: the run exists", async () => {
		const state: BoardApiState = {
			...EMPTY_BOARDS,
			kinds: ["timer"],
			runs: ["srv:r1"],
		};
		expect(await openAt("/records/run/srv:r1", state)).toBe(true);
		expect(await openAt("/records/run/srv%3Ar1", state)).toBe(true);
		expect(await openAt("/records/run/srv:r2", state)).toBe(false);
		expect(await openAt("/records/run/not-a-run", state)).toBe(false);
	});
});

describe("an API that gives no answer", () => {
	const failures: [string, () => Promise<Response>][] = [
		["offline", () => Promise.reject(new Error("offline"))],
		["too slow", () => Promise.reject(new DOMException("", "TimeoutError"))],
		["an error of its own", () => json({ error: "down" }, 503)],
		["too busy", () => json({ error: "busy" }, 429)],
	];

	test.each(
		failures
	)("%s: a real run, merc or mission page still opens", async (_case, fetchApi) => {
		const open = await Promise.all(
			[
				"/records/run/srv:r1",
				`/records/player/${MERC}`,
				"/records/mvm_mannworks_advanced",
			].map((path) => boardPlaceOpen(place(path), 0, fetchApi))
		);
		expect(open).toEqual([true, true, true]);
	});

	test("a made-up address stays closed", async () => {
		const offline = () => Promise.reject(new Error("offline"));
		const open = await Promise.all(
			[
				"/records/run/not-a-run",
				"/records/player/nobody",
				"/records/zz_no_such_mission",
				"/records/map/zz_no_such_map",
			].map((path) => boardPlaceOpen(place(path), 0, offline))
		);
		expect(open).toEqual([false, false, false, false]);
	});

	test("the last answer stands, and the API is asked again in 5 seconds", async () => {
		const { fetchApi } = boardApi({ ...EMPTY_BOARDS, kinds: ["timer"] });
		const down = () => json({ error: "down" }, 503);
		expect((await boardKinds(0, fetchApi)).timer).toBe(true);
		expect((await boardKinds(30_000, down)).timer).toBe(true);
		const later = boardApi({ ...EMPTY_BOARDS, kinds: ["runs"] });
		expect((await boardKinds(34_999, later.fetchApi)).timer).toBe(true);
		expect(later.asked).toEqual([]);
		expect((await boardKinds(35_000, later.fetchApi)).timer).toBe(false);
		expect(later.asked).toHaveLength(1);
	});

	test("a run the API does not know stays a 404", async () => {
		const { fetchApi } = boardApi({ ...EMPTY_BOARDS, kinds: ["timer"] });
		const run = place("/records/run/srv:r9");
		expect(await boardPlaceOpen(run, 0, fetchApi)).toBe(false);
	});
});

interface FakeRequest {
	nextUrl: { pathname: string };
	url: string;
}

function request(pathname: string): FakeRequest {
	return { nextUrl: { pathname }, url: `https://renown.tf${pathname}` };
}

/** The proxy with a fixed answer per page; `rest` stands for the API logging. */
function proxyWith(open: (place: BoardPlace) => boolean) {
	const asked: string[] = [];
	const passed: string[] = [];
	const proxy = recordsProxy(
		(at) => {
			asked.push(at.page);
			return Promise.resolve(open(at));
		},
		(req: FakeRequest) => {
			passed.push(req.nextUrl.pathname);
			return Promise.resolve(new Response("logged"));
		}
	);
	return { asked, passed, proxy };
}

const BOARD_PATHS = [
	"/records/map",
	"/records",
	"/records/map/mvm_mannworks",
	"/records/run/r1/opengraph-image",
];

const rewritten = (response: Response) =>
	response.headers.get("x-middleware-rewrite") ===
	`https://renown.tf${RECORDS_CLOSED_PATH}`;

describe("recordsProxy", () => {
	test("closed: every board address is rewritten to a real 404", async () => {
		const { passed, proxy } = proxyWith(() => false);
		const responses = await Promise.all(
			BOARD_PATHS.map((path) => proxy(request(path)))
		);
		expect(responses.map(rewritten)).toEqual(BOARD_PATHS.map(() => true));
		expect(passed).toEqual([]);
	});

	test("each page on its own: only the closed one is a 404", async () => {
		const { asked, proxy } = proxyWith((at) => at.page !== "recordsRun");
		const responses = await Promise.all(
			BOARD_PATHS.map((path) => proxy(request(path)))
		);
		expect(responses.map(rewritten)).toEqual([false, false, false, true]);
		expect(responses[0]?.headers.get("x-middleware-next")).toBe("1");
		expect(asked).toEqual([
			"recordsMaps",
			"records",
			"recordsMap",
			"recordsRun",
		]);
	});

	test("a closed map wall sends to the open hub, never to a 404", async () => {
		const { proxy } = proxyWith((at) => at.page === "records");
		const response = await proxy(request("/records/map"));
		expect(rewritten(response)).toBe(false);
		expect(response.status).toBe(307);
		expect(response.headers.get("location")).toBe("https://renown.tf/records");
		const closed = proxyWith(() => false);
		expect(rewritten(await closed.proxy(request("/records/map")))).toBe(true);
	});

	test("a map or a mission with no run yet sends to the open hub too; a merc or run stays a 404", async () => {
		const { proxy } = proxyWith((at) => at.page === "records");
		for (const path of [
			"/records/map/mvm_decoy",
			"/records/mvm_decoy_advanced",
		]) {
			const response = await proxy(request(path));
			expect(response.status).toBe(307);
			expect(response.headers.get("location")).toBe(
				"https://renown.tf/records"
			);
		}
		expect(rewritten(await proxy(request("/records/run/1")))).toBe(true);
		expect(
			rewritten(await proxy(request("/records/player/76561198000000002")))
		).toBe(true);
	});

	test("a made-up map or mission is a 404, even with the hub open", async () => {
		const { proxy } = proxyWith((at) => at.page === "records");
		for (const path of [
			"/records/map/zz_no_such_map",
			"/records/zz_no_such_mission",
			"/records/map/zz_no_such_map/opengraph-image",
		]) {
			expect(rewritten(await proxy(request(path)))).toBe(true);
		}
	});

	test("an address under the boards that no page answers is a 404", async () => {
		const { asked, proxy } = proxyWith(() => true);
		expect(rewritten(await proxy(request("/records/map/a/b")))).toBe(true);
		expect(rewritten(await proxy(request("/records/player")))).toBe(true);
		expect(asked).toEqual([]);
	});

	test("other addresses go to the API logging without asking the gate", async () => {
		const { asked, passed, proxy } = proxyWith(() => false);
		const response = await proxy(request("/api/renown/portal"));
		expect(await response.text()).toBe("logged");
		expect(passed).toEqual(["/api/renown/portal"]);
		expect(asked).toEqual([]);
	});
});
