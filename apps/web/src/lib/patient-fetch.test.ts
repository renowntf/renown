import { describe, expect, test } from "bun:test";

import {
	FETCH_TIMEOUT_MS,
	FetchTimeoutError,
	patientFetch,
	RETRY_DELAYS_MS,
} from "./patient-fetch";

// A read that hangs is cut off and tried again; after the last try the
// caller gets an error it can show with Retry, never an endless wait.

const QUICK = { retryDelaysMs: [1, 1], timeoutMs: 20 };
const URL_ = "http://localhost:8787/api/auth/get-session";

function counting(answer: (call: number) => Promise<Response>) {
	const calls: RequestInit[] = [];
	const fetch = (_input: string | URL | Request, init?: RequestInit) => {
		calls.push(init ?? {});
		return answer(calls.length);
	};
	return { calls, fetch };
}

describe("patientFetch", () => {
	test("waits about 8 s a try, and tries twice more", () => {
		expect(FETCH_TIMEOUT_MS).toBe(8000);
		expect(RETRY_DELAYS_MS).toEqual([500, 1500]);
	});

	test("a fetch that never resolves ends in a timeout after three tries", async () => {
		const { calls, fetch } = counting(() => new Promise<Response>(() => undefined));
		const started = Date.now();
		const failure = await patientFetch({ ...QUICK, fetch })(URL_).catch(
			(error: unknown) => error
		);
		expect(failure).toBeInstanceOf(FetchTimeoutError);
		expect(calls).toHaveLength(3);
		// Each try's signal was aborted when its time ran out.
		expect(calls.every((init) => init.signal?.aborted)).toBe(true);
		expect(Date.now() - started).toBeLessThan(2000);
	});

	test("one failure, then the answer: the answer comes back", async () => {
		const { calls, fetch } = counting((call) =>
			call === 1
				? Promise.reject(new TypeError("Failed to fetch"))
				: Promise.resolve(Response.json({ user: { id: "u1" } }))
		);
		const response = await patientFetch({ ...QUICK, fetch })(URL_);
		expect(await response.json()).toEqual({ user: { id: "u1" } });
		expect(calls).toHaveLength(2);
	});

	test("a 503 is tried again; the last answer is returned as it is", async () => {
		const flaky = counting((call) =>
			Promise.resolve(new Response(null, { status: call === 1 ? 503 : 200 }))
		);
		expect((await patientFetch({ ...QUICK, fetch: flaky.fetch })(URL_)).status).toBe(200);
		expect(flaky.calls).toHaveLength(2);
		const down = counting(() =>
			Promise.resolve(new Response(null, { status: 503 }))
		);
		expect((await patientFetch({ ...QUICK, fetch: down.fetch })(URL_)).status).toBe(503);
		expect(down.calls).toHaveLength(3);
		const missing = counting(() =>
			Promise.resolve(new Response(null, { status: 404 }))
		);
		expect((await patientFetch({ ...QUICK, fetch: missing.fetch })(URL_)).status).toBe(404);
		expect(missing.calls).toHaveLength(1);
	});

	test("a write is sent once and left alone", async () => {
		const { calls, fetch } = counting(() =>
			Promise.reject(new TypeError("Failed to fetch"))
		);
		const failure = await patientFetch({ ...QUICK, fetch })(URL_, {
			method: "POST",
		}).catch((error: unknown) => error);
		expect(failure).toBeInstanceOf(TypeError);
		expect(calls).toHaveLength(1);
		expect(calls[0]?.signal).toBeUndefined();
	});

	test("when the caller gives up, it stops at once", async () => {
		const { calls, fetch } = counting(() => new Promise<Response>(() => undefined));
		const controller = new AbortController();
		const pending = patientFetch({ fetch, retryDelaysMs: [1, 1], timeoutMs: 5000 })(
			URL_,
			{ signal: controller.signal }
		).catch((error: unknown) => error);
		controller.abort(new DOMException("Left the page", "AbortError"));
		const failure = (await pending) as DOMException;
		expect(failure.name).toBe("AbortError");
		expect(calls).toHaveLength(1);
	});
});
