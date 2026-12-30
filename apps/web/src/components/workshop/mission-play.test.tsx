import { beforeAll, describe, expect, spyOn, test } from "bun:test";
import type {
	PlayerMissionPlayAnswer,
	PlayerMissionRun,
} from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type * as PlayModule from "./mission-play";
import { MissionPlayBody } from "./mission-play-view";
import {
	askAgainMs,
	changeMade,
	partyWords,
	runWords,
} from "./mission-play-words";
import type * as ApiModule from "./workshop-api";

// The start button on a shared mission's page and its states (#360). Example
// data only: the server and the missions are made up.

const ID = "abcdefghij12";
const FREE: PlayerMissionPlayAnswer = {
	blocked: null,
	free: true,
	party: 1,
	run: null,
};
const STARTING: PlayerMissionRun = {
	canStop: true,
	connectAddress: null,
	ended: null,
	missionId: ID,
	server: "Example Missions",
	startedAt: "2026-12-01T12:00:00.000Z",
	state: "starting",
};
const READY: PlayerMissionRun = {
	...STARTING,
	connectAddress: "example.test:27015",
	state: "ready",
};
const ENDED: PlayerMissionRun = {
	...STARTING,
	canStop: false,
	ended: "The run is over: won.",
	state: "ended",
};

const nothing = () => undefined;

const render = (change: Partial<PlayerMissionPlayAnswer>, busy = false) =>
	renderToStaticMarkup(
		<MissionPlayBody
			actions={{ busy, onStart: nothing, onStop: nothing }}
			answer={{ ...FREE, ...change }}
			id={ID}
		/>
	);

const START = 'data-testid="mission-start"';
const STOP = 'data-testid="mission-stop"';
const JOIN = 'data-testid="mission-join"';

let api: typeof ApiModule;
let page: typeof PlayModule;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	page = await import("./mission-play");
	api = await import("./workshop-api");
}, 30_000);

describe("playing a shared mission on a Renown server", () => {
	test("offers the start, and says it pays nothing", () => {
		const html = render({});
		expect(html).toContain(START);
		expect(html).toContain("no XP, no drops and no records");
		expect(html).not.toContain(JOIN);
	});

	test("says why it cannot start instead of a dead button", () => {
		const blocked = render({
			blocked: "Only your party's leader can start it.",
		});
		expect(blocked).toContain("leader can start it.");
		expect(blocked).not.toContain("<button");
		const full = render({ free: false });
		expect(full).toContain("No server is free right now");
		expect(full).not.toContain("<button");
	});

	test("there is no way in before the server plays it", () => {
		const html = render({ blocked: "Your party has one.", run: STARTING });
		expect(html).toContain("Example Missions is loading it");
		expect(html).toContain(STOP);
		expect(html).not.toContain("steam://");
		expect(html).not.toContain(START);
	});

	test("once it does, the party joins and its leader may stop it", () => {
		const leader = render({ run: READY });
		expect(leader).toContain('href="steam://connect/example.test:27015"');
		expect(leader).toContain(STOP);
		const member = render({ run: { ...READY, canStop: false } });
		expect(member).toContain(JOIN);
		expect(member).not.toContain(STOP);
	});

	test("a run that is over says how, and another one can start", () => {
		const html = render({ run: ENDED });
		expect(html).toContain("The run is over: won.");
		expect(html).toContain(START);
		expect(html).not.toContain(JOIN);
	});

	test("a run of another mission leads to that mission's page", () => {
		const other = { ...READY, missionId: "zyxwvutsrq12" };
		const html = render({ run: other });
		expect(html).toContain('href="/workshop/zyxwvutsrq12"');
		expect(html).not.toContain(JOIN);
		expect(html).not.toContain(START);
	});

	test("a change on its way holds the buttons", () => {
		expect(render({}, true)).toContain("disabled");
	});

	test("the server draws the section before it knows who is there", () => {
		const html = renderToStaticMarkup(
			<page.MissionPlay id={ID} title="Two Cities" />
		);
		expect(html).toContain("Play it");
		expect(html).not.toContain("<button");
	});
});

describe("its words", () => {
	test("say where the run is, and who it is for", () => {
		expect(runWords(READY)).toBe(
			"Example Missions is ready. Only your party can join."
		);
		expect(runWords({ ...ENDED, ended: null })).toBe("The run is over.");
		expect(partyWords(1)).toBe("you");
		expect(partyWords(3)).toBe("your party of 3");
	});

	test("the page asks sooner while a server loads it", () => {
		expect(askAgainMs({ ...FREE, run: STARTING })).toBeLessThan(
			askAgainMs(FREE)
		);
		expect(askAgainMs(null)).toBe(askAgainMs(FREE));
	});
});

/** Runs `run` while the API answers in turn; null is an answer that is lost. */
async function withAnswers<T>(turns: unknown[], run: () => Promise<T>) {
	const realFetch = globalThis.fetch;
	const timeout = spyOn(AbortSignal, "timeout").mockImplementation(() =>
		AbortSignal.abort(new DOMException("Too long", "TimeoutError"))
	);
	const sent: string[] = [];
	globalThis.fetch = ((_url: URL, init: RequestInit) => {
		sent.push(init.method ?? "GET");
		const turn = turns.shift();
		if (turn) {
			return Promise.resolve(Response.json(turn));
		}
		return init.signal?.aborted
			? Promise.reject(init.signal.reason)
			: new Promise(() => undefined);
	}) as unknown as typeof fetch;
	try {
		return { result: await run(), sent };
	} finally {
		timeout.mockRestore();
		globalThis.fetch = realFetch;
	}
}

describe("a request without an answer", () => {
	const start = () => api.askMissionPlay(ID, "start");

	test("a start is not sent again: the page asks what came of it", async () => {
		const { result, sent } = await withAnswers(
			[null, { ...FREE, run: STARTING }],
			start
		);
		expect(result).toMatchObject({
			kind: "answer",
			value: { run: { state: "starting" } },
		});
		expect(sent).toEqual(["POST", "GET"]);
	});

	test("a start that never arrived says so", async () => {
		const { result } = await withAnswers([null, FREE], start);
		expect(result.kind).toBe("problem");
	});

	test("a read ends too, once", async () => {
		const { result, sent } = await withAnswers([null], () =>
			api.askMissionPlay(ID)
		);
		expect(result.kind).toBe("problem");
		expect(sent).toEqual(["GET"]);
	});

	test("the run that is there now says whether a change was made", () => {
		const other = { ...READY, missionId: "zyxwvutsrq12" };
		const made = (change: "start" | "stop") =>
			[READY, ENDED, other, null].map((run) =>
				changeMade(change, ID, { ...FREE, run })
			);
		expect(made("start")).toEqual([true, false, false, false]);
		expect(made("stop")).toEqual([false, true, true, true]);
	});
});
