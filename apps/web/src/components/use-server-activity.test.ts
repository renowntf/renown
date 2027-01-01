import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	type Mock,
	spyOn,
	test,
} from "bun:test";
import type { PortalSnapshot } from "@renown/game-data";
import type { SetStateAction } from "react";

import type { ActivityStatus } from "./playlist-data";
import type * as ActivityModule from "./use-server-activity";

// A request for the server list that is lost on a network change is given up
// on, and the next one is sent (#946). Example data only.

let activity: typeof ActivityModule;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	activity = await import("./use-server-activity");
}, 30_000);

const page = globalThis as unknown as Record<string, unknown>;
const before = ["document", "fetch"].map(
	(name) => [name, Object.getOwnPropertyDescriptor(page, name)] as const
);
const put = (name: string, value: unknown) =>
	Object.defineProperty(page, name, { configurable: true, value });

let timeout: Mock<typeof AbortSignal.timeout>;

beforeEach(() => {
	put("document", { visibilityState: "visible" });
	timeout = spyOn(AbortSignal, "timeout").mockImplementation(() =>
		AbortSignal.abort(new DOMException("Too long", "TimeoutError"))
	);
});

afterEach(() => {
	timeout.mockRestore();
	for (const [name, descriptor] of before) {
		if (descriptor) {
			Object.defineProperty(page, name, descriptor);
		} else {
			delete page[name];
		}
	}
});

/** The API answers each ask in turn: a list, no connection, or an answer that
 * never comes (null). */
function answers(...turns: (Error | string[] | null)[]) {
	put("fetch", (_url: URL, init: RequestInit) => {
		const turn = turns.shift();
		if (turn instanceof Error) {
			return Promise.reject(turn);
		}
		if (turn) {
			return Promise.resolve(Response.json({ servers: turn }));
		}
		return init.signal?.aborted
			? Promise.reject(init.signal.reason)
			: new Promise(() => undefined);
	});
}

/** The asker with the state of a page around it. */
function list(signal = new AbortController().signal) {
	const shown = {
		apiDown: false,
		snapshot: { activity: [] } as unknown as PortalSnapshot,
		status: "loading" as ActivityStatus,
	};
	const after = <T>(current: T, action: SetStateAction<T>): T =>
		action instanceof Function ? action(current) : action;
	const ask = activity.serverListAsker(
		{
			setActivityStatus: (next) => {
				shown.status = after(shown.status, next);
			},
			setApiDown: (next) => {
				shown.apiDown = after(shown.apiDown, next);
			},
			setSnapshot: (next) => {
				shown.snapshot = after(shown.snapshot, next);
			},
		},
		signal
	);
	const servers = () => shown.snapshot.activity as unknown as string[];
	return { ask, servers, shown };
}

describe("the server list", () => {
	test("a lost request keeps the list, and the next one is sent", async () => {
		answers(["one"], null, ["one", "two"]);
		const { ask, servers, shown } = list();
		await ask();
		await ask();
		expect(servers()).toEqual(["one"]);
		expect(shown).toMatchObject({ apiDown: false, status: "ready" });
		await ask();
		expect(servers()).toEqual(["one", "two"]);
	});

	test("a lost first request says so, and the next one can still load it", async () => {
		answers(null, ["one"]);
		const { ask, shown } = list();
		await ask();
		expect(shown).toMatchObject({ apiDown: false, status: "error" });
		await ask();
		expect(shown.status).toBe("ready");
	});

	test("a change while a request is out is asked for right after it", async () => {
		answers(["one"], ["one", "two"], ["never"]);
		const { ask, servers } = list();
		const first = ask();
		await Promise.all([ask(true), ask(true)]);
		await first;
		expect(servers()).toEqual(["one", "two"]);
	});

	test("a second plain ask while one is out is left alone", async () => {
		answers(["one"], ["never"]);
		const { ask, servers } = list();
		await Promise.all([ask(), ask()]);
		expect(servers()).toEqual(["one"]);
	});

	test("no connection takes the list away", async () => {
		answers(["one"], new TypeError("Failed to fetch"));
		const { ask, servers, shown } = list();
		await ask();
		await ask();
		expect(servers()).toEqual([]);
		expect(shown).toMatchObject({ apiDown: true, status: "offline" });
	});

	test("a closed page says nothing", async () => {
		answers(null);
		const closed = new AbortController();
		closed.abort();
		const { ask, shown } = list(closed.signal);
		await ask();
		expect(shown).toMatchObject({ apiDown: false, status: "loading" });
	});
});
