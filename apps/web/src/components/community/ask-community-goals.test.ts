import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";

import {
	ASK_TIMEOUT_MS,
	askCommunityGoals,
	type GoalsFetch,
	loadAfter,
	pollCommunityGoals,
} from "./ask-community-goals";
import type { CommunityLoad } from "./use-community-goals";

// The fight's asks of the goals, with the clock in the test's hands: an API
// that never answers ends the ask after 10 s as nothing to show (the card
// then hides and the dialog says the numbers did not come in), the next
// poll brings the numbers back, a newer ask calls off an older one, and
// nothing is told once the page has gone.

const URL_GOALS = new URL("http://api.test/api/renown/community-goals");
const POLL_MS = 60_000;

/** An API that never answers: the request hangs until it is called off. */
const hangs: GoalsFetch = (_url, init) =>
	new Promise((_done, fail) => {
		init.signal?.addEventListener("abort", () =>
			fail(new DOMException("aborted", "AbortError"))
		);
	});

/** A fetch that never settles and does not heed its signal either. */
const neverSettles: GoalsFetch = () => new Promise(() => undefined);

/** An answer whose body never finishes arriving. */
const bodyHangs: GoalsFetch = async () =>
	new Response(new ReadableStream({ start: () => undefined }), {
		status: 200,
	});

const answers =
	(status: number, body: unknown): GoalsFetch =>
	async () =>
		new Response(JSON.stringify(body), { status });

const parse = (answer: unknown) =>
	answer && typeof answer === "object" && "goals" in answer
		? (answer.goals as string[])
		: null;

/** Lets every settled promise run on. */
async function flush() {
	for (let turn = 0; turn < 20; turn += 1) {
		// biome-ignore lint/performance/noAwaitInLoops: one microtask turn at a time
		await Promise.resolve();
	}
}

/** The page's load and goals, as use-community-goals.ts keeps them. */
function page() {
	const seen: { goals: string[] | null; load: CommunityLoad } = {
		goals: null,
		load: "loading",
	};
	return {
		onAnswer: (answer: string[] | null) => {
			if (answer) {
				seen.goals = answer;
			}
			seen.load = loadAfter(seen.load, answer !== null);
		},
		seen,
	};
}

beforeEach(() => {
	jest.useFakeTimers();
});

afterEach(() => {
	jest.useRealTimers();
});

describe("one ask", () => {
	test("an API that never answers ends the ask after 10 s as nothing to show", async () => {
		let settled: unknown = "waiting";
		askCommunityGoals({
			fetcher: hangs,
			parse,
			signal: new AbortController().signal,
			url: URL_GOALS,
		}).then((answer) => {
			settled = answer;
		});
		jest.advanceTimersByTime(ASK_TIMEOUT_MS - 1);
		await flush();
		expect(settled).toBe("waiting");
		jest.advanceTimersByTime(1);
		await flush();
		expect(settled).toBeNull();
		expect(ASK_TIMEOUT_MS).toBe(10_000);
	});

	for (const [name, fetcher] of [
		["a fetch that never settles, deaf to its signal", neverSettles],
		["an answer whose body never ends", bodyHangs],
	] as const) {
		test(`${name}: nothing to show after 10 s`, async () => {
			let settled: unknown = "waiting";
			askCommunityGoals({
				fetcher,
				parse,
				signal: new AbortController().signal,
				url: URL_GOALS,
			}).then((answer) => {
				settled = answer;
			});
			jest.advanceTimersByTime(ASK_TIMEOUT_MS - 1);
			await flush();
			expect(settled).toBe("waiting");
			jest.advanceTimersByTime(1);
			await flush();
			expect(settled).toBeNull();
		});
	}

	test("an ask called off for a newer one answers undefined", async () => {
		const controller = new AbortController();
		const asked = askCommunityGoals({
			fetcher: hangs,
			parse,
			signal: controller.signal,
			url: URL_GOALS,
		});
		controller.abort();
		expect(await asked).toBeUndefined();
	});

	test("a good answer is read by the parser; an error status is nothing", async () => {
		const ask = (fetcher: GoalsFetch) =>
			askCommunityGoals({
				fetcher,
				parse,
				signal: new AbortController().signal,
				url: URL_GOALS,
			});
		expect(await ask(answers(200, { goals: ["saint-nickel"] }))).toEqual([
			"saint-nickel",
		]);
		expect(await ask(answers(503, { goals: ["saint-nickel"] }))).toBeNull();
	});
});

describe("the page's polling", () => {
	test("a stall turns the page offline after 10 s; the next poll brings the numbers", async () => {
		const { onAnswer, seen } = page();
		const replies = [neverSettles, answers(200, { goals: ["sir-sleighs"] })];
		let asks = 0;
		const stop = pollCommunityGoals({
			everyMs: POLL_MS,
			fetcher: (url, init) => {
				asks += 1;
				return (replies[asks - 1] ?? hangs)(url, init);
			},
			onAnswer,
			parse,
			url: URL_GOALS,
		});
		jest.advanceTimersByTime(ASK_TIMEOUT_MS - 1);
		await flush();
		expect(seen.load).toBe("loading");
		jest.advanceTimersByTime(1);
		await flush();
		expect(seen).toEqual({ goals: null, load: "offline" });
		jest.advanceTimersByTime(POLL_MS - ASK_TIMEOUT_MS);
		await flush();
		expect(asks).toBe(2);
		expect(seen).toEqual({ goals: ["sir-sleighs"], load: "live" });
		stop();
	});

	test("live numbers stay up through a later stall", async () => {
		const { onAnswer, seen } = page();
		const replies = [answers(200, { goals: ["sir-sleighs"] }), hangs];
		let asks = 0;
		const stop = pollCommunityGoals({
			everyMs: POLL_MS,
			fetcher: (url, init) => {
				asks += 1;
				return (replies[asks - 1] ?? hangs)(url, init);
			},
			onAnswer,
			parse,
			url: URL_GOALS,
		});
		await flush();
		expect(seen.load).toBe("live");
		jest.advanceTimersByTime(POLL_MS + ASK_TIMEOUT_MS);
		await flush();
		expect(seen).toEqual({ goals: ["sir-sleighs"], load: "live" });
		stop();
	});

	test("a newer ask calls off the older one, which is never told", async () => {
		const signals: AbortSignal[] = [];
		const told: (string[] | null)[] = [];
		const stop = pollCommunityGoals({
			everyMs: 5000,
			fetcher: (url, init) => {
				signals.push(init.signal as AbortSignal);
				return signals.length === 1
					? hangs(url, init)
					: answers(200, { goals: ["newer"] })(url, init);
			},
			onAnswer: (answer) => told.push(answer),
			parse,
			url: URL_GOALS,
		});
		jest.advanceTimersByTime(5000);
		await flush();
		expect(signals[0]?.aborted).toBe(true);
		expect(told).toEqual([["newer"]]);
		stop();
	});

	test("an answer asked for before a vote is dropped, the next one is told", async () => {
		const told: (string[] | null)[] = [];
		let votes = 0;
		const stop = pollCommunityGoals({
			everyMs: 5000,
			fetcher: answers(200, { goals: ["a goal"] }),
			onAnswer: (answer) => told.push(answer),
			parse,
			turn: () => votes,
			url: URL_GOALS,
		});
		votes += 1;
		await flush();
		expect(told).toEqual([]);
		jest.advanceTimersByTime(5000);
		await flush();
		expect(told).toEqual([["a goal"]]);
		stop();
	});

	test("once the page has gone nothing is told and nothing more is asked", async () => {
		const told: unknown[] = [];
		let asks = 0;
		const late: GoalsFetch = () =>
			new Promise((done) => {
				setTimeout(() => done(Response.json({ goals: ["late"] })), 3000);
			});
		const stop = pollCommunityGoals({
			everyMs: POLL_MS,
			fetcher: (url, init) => {
				asks += 1;
				return late(url, init);
			},
			onAnswer: (answer) => told.push(answer),
			parse,
			url: URL_GOALS,
		});
		jest.advanceTimersByTime(1000);
		stop();
		jest.advanceTimersByTime(POLL_MS * 3);
		await flush();
		expect(told).toEqual([]);
		expect(asks).toBe(1);
	});

	test("a hidden tab skips the poll", () => {
		let asks = 0;
		let hidden = true;
		const stop = pollCommunityGoals({
			everyMs: POLL_MS,
			fetcher: (url, init) => {
				asks += 1;
				return answers(200, { goals: [] })(url, init);
			},
			onAnswer: () => undefined,
			parse,
			skip: () => hidden,
			url: URL_GOALS,
		});
		jest.advanceTimersByTime(POLL_MS * 2);
		expect(asks).toBe(1);
		hidden = false;
		jest.advanceTimersByTime(POLL_MS);
		expect(asks).toBe(2);
		stop();
	});
});
