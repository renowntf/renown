import { afterEach, describe, expect, test } from "bun:test";

import { readMatchReport } from "./portal/match-report";

// How the run report's page reads its run: what it asks for again, and what
// it tells the merc in the end. Example data only.

const URL = "http://localhost:8787/api/renown/match?runId=example";
const realFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = realFetch;
});

/** Answers the calls in turn, the last one for good; null is a lost one. */
function answers(...statuses: (number | null)[]): { calls: number } {
	const sent = { calls: 0 };
	globalThis.fetch = (() => {
		const status = statuses[Math.min(sent.calls, statuses.length - 1)];
		sent.calls++;
		return status === null || status === undefined
			? Promise.reject(new TypeError("Failed to fetch"))
			: Promise.resolve(Response.json({ run: "example" }, { status }));
	}) as unknown as typeof fetch;
	return sent;
}

const read = (signal = new AbortController().signal) =>
	readMatchReport(URL, signal, () => Promise.resolve());

describe("reading a run report", () => {
	test("a run that is not saved yet is asked for again", async () => {
		const sent = answers(404, 404, 200);
		expect(await read()).toEqual({ answer: { run: "example" }, kind: "ready" });
		expect(sent.calls).toBe(3);
	});

	test("one failed or lost answer does not cost the report", async () => {
		for (const bad of [503, null]) {
			const sent = answers(bad, 200);
			expect((await read())?.kind).toBe("ready");
			expect(sent.calls).toBe(2);
		}
	});

	test("it ends: no such run, or no answer", async () => {
		const none = answers(404);
		expect(await read()).toEqual({ kind: "missing" });
		expect(none.calls).toBe(8);
		const lost = answers(null);
		expect(await read()).toEqual({ kind: "failed" });
		expect(lost.calls).toBe(8);
	});

	test("signed out, refused or without Steam is asked once", async () => {
		const out = answers(401);
		expect(await read()).toEqual({ kind: "sign-in" });
		expect(out.calls).toBe(1);
		const noSteam = answers(409);
		expect(await read()).toEqual({ kind: "steam" });
		expect(noSteam.calls).toBe(1);
		const refused = answers(400);
		expect(await read()).toEqual({ kind: "missing" });
		expect(refused.calls).toBe(1);
	});

	test("a page that is gone stops asking", async () => {
		const gone = new AbortController();
		gone.abort();
		const sent = answers(404);
		expect(await read(gone.signal)).toBeNull();
		expect(sent.calls).toBe(1);
	});
});
