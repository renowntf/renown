import { beforeAll, describe, expect, spyOn, test } from "bun:test";
import type { PrivateServerAnswer, PrivateServerView } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type * as ApiModule from "./private-server-api";
import { PrivateServerBody } from "./private-server-view";
import {
	askAgainMs,
	changeMade,
	goneWords,
	serverWords,
	takesMercs,
} from "./private-server-words";

// What /private shows. Example data only: the mercs and the server are made
// up.

let api: typeof ApiModule;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	api = await import("./private-server-api");
}, 30_000);

const HOST = {
	image: null,
	name: "Example Saxton",
	steamId: "76561198000000001",
};
const FRIEND = { image: null, name: null, steamId: "76561198000000002" };
const SERVER: PrivateServerView = {
	allow: [HOST, FRIEND],
	closing: false,
	connectAddress: "example.test:27015",
	label: "Example Missions",
	maxPlayers: 6,
	players: 2,
	ready: true,
};
const NOTHING: PrivateServerAnswer = { invited: [], pass: null, server: null };
const PASS = { until: "2027-01-31T12:00:00.000Z" };
const WAITING = { ...SERVER, connectAddress: null, ready: false };

const nothing = () => undefined;

function render(answer: PrivateServerAnswer): string {
	return renderToStaticMarkup(
		<PrivateServerBody
			actions={{
				busy: false,
				onAdd: nothing,
				onClose: nothing,
				onCopy: nothing,
				onOpen: nothing,
				onRemove: nothing,
			}}
			answer={answer}
			zone="UTC"
		/>
	);
}

describe("the private server page", () => {
	test("without a Pass there is no button, and nothing about buying one", () => {
		const html = render(NOTHING);
		expect(html).toContain("Nobody has let you on a private server yet");
		expect(html).not.toContain("<button");
		expect(html).not.toMatch(/pass|buy|\$|sale/i);
	});

	test("a Pass holder may open one", () => {
		const html = render({ ...NOTHING, pass: PASS });
		expect(html).toContain('data-testid="private-open"');
		expect(html).not.toContain('data-testid="private-own"');
	});

	test("the host joins, edits the list and closes it, but stays on it", () => {
		const html = render({ ...NOTHING, pass: PASS, server: SERVER });
		expect(html).toContain('href="steam://connect/example.test:27015"');
		expect(html).toContain("2 of 6");
		expect(html).toContain(`aria-label="Remove ${FRIEND.steamId}"`);
		expect(html).not.toContain(`aria-label="Remove ${HOST.name}"`);
		expect(html).toContain('data-testid="private-close"');
		expect(html).not.toContain('data-testid="private-open"');
	});

	test("a closing server takes no more changes", () => {
		const html = render({ ...NOTHING, server: { ...SERVER, closing: true } });
		expect(html).toContain("when the run in progress is over");
		expect(html).not.toContain("<button");
	});

	test("there is no way in before the server is ready", () => {
		const html = render({
			invited: [
				{ connectAddress: null, host: HOST, label: "Example", ready: false },
			],
			pass: PASS,
			server: WAITING,
		});
		expect(html).not.toContain("steam://");
		expect(html).toContain("Getting ready");
	});

	test("a merc on the list sees whose server it is, and joins", () => {
		const html = render({
			...NOTHING,
			invited: [
				{
					connectAddress: "example.test:27015",
					host: HOST,
					label: "Example Missions",
					ready: true,
				},
			],
		});
		expect(html).toContain('data-testid="private-join"');
		expect(html).toContain(HOST.name);
		expect(html).not.toContain('data-testid="private-none"');
	});
});

describe("its words", () => {
	test("say where the server stands", () => {
		expect(serverWords(WAITING)).toContain("Getting it ready");
		expect(serverWords(SERVER)).toContain("for 15 minutes");
	});

	test("say why a server is gone, and nothing while it is there", () => {
		const after = { ...NOTHING, pass: PASS };
		expect(goneWords(null, after)).toBeNull();
		expect(goneWords(SERVER, { ...after, server: SERVER })).toBeNull();
		// Why it went is not known: a merc joined it, or it stopped answering.
		expect(goneWords(WAITING, after)).toContain("could not be made private");
		expect(goneWords(WAITING, after, true)).toContain("is closed");
		expect(goneWords(SERVER, after)).toContain("went back");
	});

	test("mercs are added to a server that is there and not closing", () => {
		expect(takesMercs(SERVER)).toBe(true);
		expect(takesMercs(WAITING)).toBe(true);
		expect(takesMercs({ ...SERVER, closing: true })).toBe(false);
		expect(takesMercs(null)).toBe(false);
	});

	test("the page asks sooner while a server gets ready", () => {
		expect(askAgainMs({ ...NOTHING, server: WAITING })).toBeLessThan(
			askAgainMs(NOTHING)
		);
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
	const open = () => api.askPrivateServer({ path: "/open" });

	test("a change is not sent again: the page asks what came of it", async () => {
		const there = { ...NOTHING, pass: PASS, server: WAITING };
		const { result, sent } = await withAnswers([null, there], open);
		expect(result).toMatchObject({ data: { server: WAITING }, ok: true });
		expect(sent).toEqual(["POST", "GET"]);
	});

	test("a change that never arrived says so", async () => {
		const { result } = await withAnswers([null, NOTHING], open);
		expect(result).toMatchObject({ lost: true, ok: false });
	});

	test("a read ends too, once", async () => {
		const { result, sent } = await withAnswers([null], () =>
			api.askPrivateServer()
		);
		expect(result.ok).toBe(false);
		expect(sent).toEqual(["GET"]);
	});

	test("what is there now says whether a change was made", () => {
		const has = { ...NOTHING, server: SERVER };
		const closing = { ...NOTHING, server: { ...SERVER, closing: true } };
		const list = (body: { add?: string[]; remove?: string[] }) =>
			changeMade({ body, path: "/list" }, has);
		expect(changeMade({ path: "/open" }, has)).toBe(true);
		expect(changeMade({ path: "/open" }, closing)).toBe(false);
		expect(changeMade({ path: "/close" }, has)).toBe(false);
		expect(changeMade({ path: "/close" }, closing)).toBe(true);
		expect(changeMade({ path: "/close" }, NOTHING)).toBe(true);
		expect(list({ add: [FRIEND.steamId] })).toBe(true);
		expect(list({ add: ["76561198000000003"] })).toBe(false);
		expect(list({ remove: [FRIEND.steamId] })).toBe(false);
		expect(list({ remove: ["76561198000000003"] })).toBe(true);
	});
});
