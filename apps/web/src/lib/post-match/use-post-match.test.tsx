import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type * as UsePostMatchModule from "./use-post-match";

// The buttons after a run, when the API does not answer. Example data only.

const realFetch = globalThis.fetch;
let hook: typeof UsePostMatchModule;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	hook = await import("./use-post-match");
});

afterAll(() => {
	globalThis.fetch = realFetch;
});

/** The post-match state of a signed-in merc, as a page has it. */
function postMatch(): UsePostMatchModule.PostMatchHandle {
	const seen: UsePostMatchModule.PostMatchHandle[] = [];
	function Probe() {
		seen.push(hook.usePostMatch(true));
		return null;
	}
	renderToStaticMarkup(<Probe />);
	const [handle] = seen;
	if (!handle) {
		throw new Error("The hook did not run");
	}
	return handle;
}

test("a press without an answer is given up on, sent once, and frees the buttons", async () => {
	const timeout = spyOn(AbortSignal, "timeout").mockImplementation(() =>
		AbortSignal.abort(new DOMException("Too long", "TimeoutError"))
	);
	const sent: string[] = [];
	globalThis.fetch = ((url: URL, init: RequestInit) => {
		sent.push(`${init.method ?? "GET"} ${url.pathname}`);
		return init.signal?.aborted
			? Promise.reject(init.signal.reason)
			: new Promise(() => undefined);
	}) as unknown as typeof fetch;
	try {
		await postMatch().ready();
		expect(sent).toEqual(["POST /api/renown/post-match/ready"]);
		// The next press goes out: the first one is no longer in flight.
		await postMatch().leave();
		expect(sent).toHaveLength(2);
	} finally {
		timeout.mockRestore();
	}
});
