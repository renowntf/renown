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
import { renderToStaticMarkup } from "react-dom/server";

import type * as RotationModule from "./use-contract-rotation";

// The contracts are one store for the whole page: a request that is lost on a
// network change must not hold it for every screen (#946). Example data only.

let rotation: typeof RotationModule;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	rotation = await import("./use-contract-rotation");
}, 30_000);

const realFetch = globalThis.fetch;
const settle = () => new Promise((done) => setImmediate(done));
const NO_CONNECTION = "No connection. Try again in a minute.";

let timeout: Mock<typeof AbortSignal.timeout>;
let sent: string[];

beforeEach(() => {
	sent = [];
	timeout = spyOn(AbortSignal, "timeout").mockImplementation(() =>
		AbortSignal.abort(new DOMException("Too long", "TimeoutError"))
	);
});

afterEach(() => {
	timeout.mockRestore();
	globalThis.fetch = realFetch;
});

/** The day's orders as the API answers them. */
const board = (ids: string[], tracked: string[] = []) => ({
	daily: {
		contracts: ids.map((id) => ({
			goal: 10,
			id,
			title: id,
			tracked: tracked.includes(id),
		})),
		resetsAt: "2099-12-03T00:00:00.000Z",
	},
	weekly: { contracts: [], resetsAt: "2099-12-08T00:00:00.000Z" },
});

/** The API answers each request in turn; null is an answer that is lost. */
function answers(...turns: unknown[]) {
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
}

/** The hook as a signed-in screen has it. */
function hook() {
	const seen: ReturnType<typeof rotation.useContractRotation>[] = [];
	function Probe() {
		seen.push(rotation.useContractRotation(true));
		return null;
	}
	renderToStaticMarkup(<Probe />);
	const [made] = seen;
	if (!made) {
		throw new Error("The hook did not run");
	}
	return made;
}

/** A screen that has the orders already. */
async function screenWith(ids: string[]) {
	answers(board(ids));
	const screen = hook();
	screen.refresh();
	await settle();
	sent = [];
	return screen;
}

describe("a request for the contracts that is lost", () => {
	test("does not stay on its way: the next screen asks again", async () => {
		answers(null, board(["one"]));
		hook().refresh();
		await settle();
		hook().refresh();
		await settle();
		expect(sent).toEqual(["GET", "GET"]);
	});
});

describe("a reroll whose answer is lost", () => {
	test("is not sent again, and shows the contract that came", async () => {
		const screen = await screenWith(["one", "two"]);
		answers(null, board(["one", "new"]));
		const result = await screen.reroll("two");
		expect(result).toMatchObject({ contract: { id: "new" }, ok: true });
		expect(sent).toEqual(["POST", "GET"]);
	});

	test("that never arrived says so, and the button works again", async () => {
		const screen = await screenWith(["one", "two"]);
		answers(null, board(["one", "two"]));
		expect(await screen.reroll("two")).toEqual({
			ok: false,
			reason: NO_CONNECTION,
		});
		answers(null, null);
		expect(await screen.reroll("two")).toEqual({
			ok: false,
			reason: NO_CONNECTION,
		});
	});
});

describe("a Track press whose answer is lost", () => {
	test("counts when the boards say so", async () => {
		const screen = await screenWith(["one", "two"]);
		answers(null, board(["one", "two"], ["two"]));
		expect(await screen.track("two", true)).toEqual({ ok: true });
		expect(sent).toEqual(["POST", "GET"]);
	});

	test("that never arrived says so, and the button works again", async () => {
		const screen = await screenWith(["one", "two"]);
		for (const _press of ["first", "second"]) {
			answers(null, board(["one", "two"]));
			expect(await screen.track("two", true)).toEqual({
				ok: false,
				reason: NO_CONNECTION,
			});
		}
	});
});
