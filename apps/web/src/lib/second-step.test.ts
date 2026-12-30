import { describe, expect, test } from "bun:test";
import type { SecondStepAsk } from "@renown/game-data";

import {
	askForStep,
	onStepChange,
	openStep,
	steppedFetch,
	withJson,
} from "./second-step";

const URL_ = new URL("http://localhost:8787/api/renown/admin/fleet");
const WRITE: RequestInit = { body: "{}", method: "POST" };
const ASK = { code: "confirm_it_is_you", error: "Confirm it's you to go on" };

/** A fetch that gives each answer once, in order. */
function answering(...answers: { body: unknown; status: number }[]) {
	const calls: RequestInit[] = [];
	const fetchImpl = async (_: URL, init: RequestInit) => {
		const next = answers[calls.length];
		calls.push(init);
		return Response.json(next?.body, { status: next?.status });
	};
	return { calls, fetchImpl };
}

/** A person who passes the step, or closes the sheet. */
function person(passes: boolean) {
	const asks: SecondStepAsk[] = [];
	const prompt = async (ask: SecondStepAsk) => {
		asks.push(ask);
		return passes;
	};
	return { asks, prompt };
}

describe("A call the API wants confirmed", () => {
	test("asks, then sends the same call again", async () => {
		const { calls, fetchImpl } = answering(
			{ body: ASK, status: 403 },
			{ body: { maxActive: 3 }, status: 200 }
		);
		const { asks, prompt } = person(true);
		const response = await steppedFetch(URL_, WRITE, { fetchImpl, prompt });
		expect(await response.json()).toEqual({ maxActive: 3 });
		expect(asks).toEqual([{ action: null, code: "confirm_it_is_you" }]);
		expect(calls).toEqual([WRITE, WRITE]);
	});

	test("asks for the one action the API named", async () => {
		const { fetchImpl } = answering(
			{ body: { ...ASK, action: "role:u-1" }, status: 403 },
			{ body: {}, status: 200 }
		);
		const { asks, prompt } = person(true);
		await steppedFetch(URL_, WRITE, { fetchImpl, prompt });
		expect(asks[0]?.action).toBe("role:u-1");
	});

	test("closing the sheet hands back the refusal and sends nothing", async () => {
		const { calls, fetchImpl } = answering({ body: ASK, status: 403 });
		const { prompt } = person(false);
		const response = await steppedFetch(URL_, WRITE, { fetchImpl, prompt });
		expect(response.status).toBe(403);
		expect(await response.json()).toEqual(ASK);
		expect(calls).toHaveLength(1);
	});

	test("other refusals and answers never ask", async () => {
		const { asks, prompt } = person(true);
		for (const answer of [
			{ body: { error: "Admins only" }, status: 403 },
			{ body: ASK, status: 409 },
			{ body: {}, status: 200 },
		]) {
			const { calls, fetchImpl } = answering(answer);
			const response = await steppedFetch(URL_, WRITE, { fetchImpl, prompt });
			expect(response.status).toBe(answer.status);
			expect(calls).toHaveLength(1);
		}
		expect(asks).toEqual([]);
	});

	test("stops asking when the API keeps refusing", async () => {
		const refusal = { body: ASK, status: 403 };
		const { calls, fetchImpl } = answering(refusal, refusal, refusal, refusal);
		const { asks, prompt } = person(true);
		const response = await steppedFetch(URL_, WRITE, { fetchImpl, prompt });
		expect(response.status).toBe(403);
		expect(asks).toHaveLength(2);
		expect(calls).toHaveLength(3);
	});
});

describe("A call to the auth API", () => {
	test("a POST with nothing to tell still sends JSON", () => {
		const bare: { body?: Record<string, unknown>; method: string } = {
			method: "POST",
		};
		expect(withJson(bare)).toEqual({ body: {}, method: "POST" });
	});

	test("a body stays as it is, and a read gets none", () => {
		const write = { body: { code: "123456" }, method: "POST" };
		expect(withJson(write)).toBe(write);
		expect(withJson({ method: "GET" })).toEqual({ method: "GET" });
	});
});

describe("The confirm sheet", () => {
	const confirm: SecondStepAsk = { action: null, code: "confirm_it_is_you" };
	const role: SecondStepAsk = { action: "role:u-1", code: "confirm_it_is_you" };

	test("counts as closed where no page can show it", async () => {
		expect(await askForStep(confirm)).toBe(false);
		expect(openStep()).toBeNull();
	});

	test("opens once for calls that ask the same, one after another for others", async () => {
		const stop = onStepChange(() => undefined);
		const first = askForStep(confirm);
		const second = askForStep(confirm);
		const other = askForStep(role);
		expect(openStep()?.ask).toEqual(confirm);
		openStep()?.settle(true);
		expect(await Promise.all([first, second])).toEqual([true, true]);
		expect(openStep()?.ask).toEqual(role);
		openStep()?.settle(false);
		expect(await other).toBe(false);
		expect(openStep()).toBeNull();
		stop();
	});
});
