import { afterEach, beforeEach, expect, test } from "bun:test";

import { createPolarClient } from "./polar-client";

// A sign-up goes on when Polar is down, slow or refuses the customer
// (renowntf/renown#264). The calls are the plugin's own, in its order.

const EMAIL = "secret-mail@renown.tf";
const realFetch = globalThis.fetch;
const realWarn = console.warn;
let notes: string[] = [];
let calls = 0;

beforeEach(() => {
	notes = [];
	calls = 0;
	console.warn = (line: string) => {
		notes.push(line);
	};
});

afterEach(() => {
	console.warn = realWarn;
	globalThis.fetch = realFetch;
});

function polarAnswers(answer: (request: Request) => Promise<Response>) {
	globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
		calls += 1;
		return answer(new Request(input, init));
	}) as typeof fetch;
}

async function signUp() {
	const { customers } = createPolarClient({
		accessToken: "polar-test-token",
		server: "sandbox",
	});
	const { result } = await customers.list({ email: EMAIL });
	if (!result.items[0]) {
		await customers.create({ email: EMAIL, name: "Example" });
	}
	return result.items.length;
}

test("a Polar outage does not stop a sign-up", async () => {
	polarAnswers(() =>
		Promise.resolve(
			new Response(JSON.stringify({ detail: EMAIL }), {
				headers: { "content-type": "application/json" },
				status: 503,
			})
		)
	);
	expect(await signUp()).toBe(0);
	expect(calls).toBeGreaterThanOrEqual(2);
	expect(notes).toHaveLength(2);
	expect(notes.join("\n")).not.toContain(EMAIL);
});

test("no connection to Polar does not stop a sign-up", async () => {
	polarAnswers(() => Promise.reject(new TypeError(`refused ${EMAIL}`)));
	expect(await signUp()).toBe(0);
	expect(notes).toHaveLength(2);
	expect(notes.join("\n")).not.toContain(EMAIL);
});

test("a Polar that never answers is given up after 3 seconds a call", async () => {
	polarAnswers(
		(request) =>
			new Promise((_, reject) => {
				request.signal.addEventListener("abort", () =>
					reject(request.signal.reason)
				);
			})
	);
	const start = Date.now();
	expect(await signUp()).toBe(0);
	expect(Date.now() - start).toBeLessThan(9000);
	expect(notes).toHaveLength(2);
}, 15_000);
