import {
	afterAll,
	beforeAll,
	beforeEach,
	expect,
	type Mock,
	spyOn,
	test,
} from "bun:test";
import { type ChatLine, SECOND_STEP_CODES } from "@renown/game-data";

import { onStepChange, openStep } from "@/lib/second-step";
import type * as ChatApiModule from "./chat-api";

// A post that gets no answer ends after the time limit (#933). Example data
// only: the line and its writer are made up.

const LINE: ChatLine = {
	at: "2026-12-01T12:00:00.000Z",
	author: {
		avatar: null,
		name: "Example Gray",
		steamId: "76561198000009002",
	},
	badges: null,
	id: "17645904000000000",
	kind: "player",
	mentions: [],
	replyTo: null,
	source: { kind: "web" },
	system: null,
	text: "need a medic",
};

const realFetch = globalThis.fetch;
/** Stand in for the browser's timers, one for each request. */
let timers: AbortController[] = [];
let timeout: Mock<typeof AbortSignal.timeout>;
/** What the API answers, in order. After the last one it stays silent. */
let answers: Response[] = [];
let api: typeof ChatApiModule;

const settle = () => new Promise((done) => setTimeout(done, 5));
const letTimePass = (index: number) =>
	timers[index]?.abort(new DOMException("late", "TimeoutError"));

function fakeFetch(_input: URL, init: RequestInit): Promise<Response> {
	const answer = answers.shift();
	if (answer) {
		return Promise.resolve(answer);
	}
	return new Promise((_resolve, reject) => {
		init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
	});
}

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	globalThis.fetch = fakeFetch as unknown as typeof fetch;
	timeout = spyOn(AbortSignal, "timeout").mockImplementation(() => {
		const timer = new AbortController();
		timers.push(timer);
		return timer.signal;
	});
	api = await import("./chat-api");
});

beforeEach(() => {
	timers = [];
	answers = [];
});

afterAll(() => {
	globalThis.fetch = realFetch;
	timeout.mockRestore();
});

test("a line without an answer ends with words for the box", async () => {
	const sent = api.postPartyChat("need a medic");
	await settle();
	expect(timers).toHaveLength(1);
	letTimePass(0);
	expect(await sent).toEqual({
		refusal: {
			error:
				"Renown did not answer in time. Check the chat before you send it again.",
			reason: "invalid",
		},
	});
});

test("a read without an answer ends too", async () => {
	const read = api.readChat(null);
	await settle();
	letTimePass(0);
	expect(await read).toEqual({
		error: "Renown did not answer in time. Try again.",
		ok: false,
		status: 0,
	});
});

test("the time to confirm it is you does not count", async () => {
	const stop = onStepChange(() => undefined);
	try {
		answers = [
			Response.json(
				{ code: SECOND_STEP_CODES.confirm, error: "Confirm it's you" },
				{ status: 403 }
			),
			Response.json({ line: LINE }, { status: 201 }),
		];
		const sent = api.postChat({ text: "need a medic" });
		await settle();
		expect(openStep()).not.toBeNull();
		letTimePass(0);
		openStep()?.settle(true);
		expect(await sent).toMatchObject({ line: { id: LINE.id } });
		expect(timers).toHaveLength(2);
	} finally {
		stop();
	}
});
