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
import { boardKinds, boardPlaceOpen, forgetRecordsGate } from "./records-gate";
import { RECORDS_CLOSED_PATH, recordsProxy } from "./records-proxy";

// The server's reader of the per-board gate: each kind from the API, each
// page open while one of its kinds has rows and, for a page of one thing,
// while that thing has rows. Closed on any failure, kept 30 seconds.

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

describe("boardPlaceOpen: each page, zero rows and one row", () => {
	test.each([
		"/stats",
		"/records",
		"/records/map",
		"/records/map/mvm_mannworks",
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
		// The time trials and the Gauntlet live on Records alone, the MvM
		// stats on Stats alone.
		const onStats = [
			"leaderboards",
			"levels",
			"mvmStats",
			"runs",
			"servers",
			"weapons",
		];
		expect(await openAt("/stats", state)).toBe(onStats.includes(kind));
		expect(await openAt("/records", state)).toBe(
			["gauntlet", "runs", "timer", "timerFeed"].includes(kind)
		);
	});

	test("a map page: its own run, not another map's", async () => {
		const state: BoardApiState = {
			...EMPTY_BOARDS,
			kinds: ["runs"],
			maps: ["mvm_mannworks"],
		};
		expect(await openAt("/records/map", state)).toBe(true);
		expect(await openAt("/records/map/mvm_mannworks", state)).toBe(true);
		expect(
			await openAt("/records/map/mvm_mannworks/opengraph-image", state)
		).toBe(true);
		expect(await openAt("/records/map/mvm_decoy", state)).toBe(false);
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
		// MvM stats alone: no page shows them, so the merc has none.
		forgetRecordsGate();
		expect(
			await openAt(`/records/player/${MERC}`, {
				...state,
				kinds: ["mvmStats"],
			})
		).toBe(false);
		forgetRecordsGate();
		const { asked, fetchApi } = boardApi({ ...EMPTY_BOARDS, kinds: ["timer"] });
		expect(
			await boardPlaceOpen(place("/records/player/nobody"), 0, fetchApi)
		).toBe(false);
		// A made-up id is not even asked about.
		expect(asked).toEqual([RECORDS_GATE_PATH]);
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
	"/stats",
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
		const { asked, proxy } = proxyWith((at) => at.page !== "recordsMap");
		const responses = await Promise.all(
			BOARD_PATHS.map((path) => proxy(request(path)))
		);
		expect(responses.map(rewritten)).toEqual([false, false, true, false]);
		expect(responses[0]?.headers.get("x-middleware-next")).toBe("1");
		expect(asked).toEqual(["stats", "records", "recordsMap", "recordsRun"]);
	});

	test("an address under the boards that no page answers is a 404", async () => {
		const { asked, proxy } = proxyWith(() => true);
		expect(rewritten(await proxy(request("/records/map/a/b")))).toBe(true);
		expect(rewritten(await proxy(request("/stats/extra")))).toBe(true);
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
