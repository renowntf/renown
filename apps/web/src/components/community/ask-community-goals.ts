// The page's asks of the community goals (use-community-goals.ts):
// GET /api/renown/community-goals, read by the page's own parser, now and
// on every refresh. An ask that gets no answer in time ends as nothing to
// show, so a request that hangs never holds the page on "Counting the
// damage" until the next refresh: the page shows the boss as it starts and
// says the live numbers are not in, and the next ask that answers brings
// them. A newer ask calls off an older one, and nothing is told once the
// page has gone. No markup here (ask-community-goals.test.ts).

import type { CommunityLoad } from "./use-community-goals";

/** The page's fetch, or a stand-in for it in a test. */
export type GoalsFetch = (url: URL, init: RequestInit) => Promise<Response>;

/** How long one ask may take before the page stops waiting for it. The API
 * answers in under a second. */
export const ASK_TIMEOUT_MS = 10_000;

/**
 * Asks once. Answers the goals as `parse` reads them; null when there is
 * nothing to show (an error, an answer `parse` refuses, or none in time);
 * undefined when `signal` called the ask off for a newer one.
 */
export async function askCommunityGoals<T>({
	fetcher,
	parse,
	signal,
	timeoutMs = ASK_TIMEOUT_MS,
	url,
}: {
	fetcher: GoalsFetch;
	parse: (answer: unknown) => T | null;
	signal: AbortSignal;
	timeoutMs?: number;
	url: URL;
}): Promise<T | null | undefined> {
	if (signal.aborted) {
		return;
	}
	// One controller ends the request and the reading of its body, whether
	// the caller calls it off or the time runs out; and the ask stops waiting
	// then even for a request or body that does not heed it.
	const own = new AbortController();
	const stop = () => own.abort();
	const gaveUp = new Promise<never>((_done, fail) => {
		own.signal.addEventListener("abort", () => fail(own.signal.reason), {
			once: true,
		});
	});
	// Heard by the races below; a late call-off has nobody left to tell.
	gaveUp.catch(() => undefined);
	signal.addEventListener("abort", stop, { once: true });
	const timer = setTimeout(stop, timeoutMs);
	try {
		const response = await Promise.race([
			fetcher(url, {
				cache: "no-store",
				credentials: "include",
				signal: own.signal,
			}),
			gaveUp,
		]);
		const answer: unknown = response.ok
			? await Promise.race([response.json(), gaveUp])
			: null;
		return parse(answer);
	} catch {
		return signal.aborted ? undefined : null;
	} finally {
		clearTimeout(timer);
		signal.removeEventListener("abort", stop);
	}
}

/** The page's state after an ask: live with an answer; with none, offline
 * unless it already has live numbers (it keeps showing those). */
export function loadAfter(
	before: CommunityLoad,
	answered: boolean
): CommunityLoad {
	if (answered) {
		return "live";
	}
	return before === "live" ? before : "offline";
}

/**
 * Asks now and every `everyMs` (an ask is skipped while `skip` says so, as
 * for a hidden tab). Each ask calls off the one before it. `onAnswer` hears
 * every ask that ends (null: nothing to show), never one called off, and
 * nothing after the answer, a stop, is called.
 */
export function pollCommunityGoals<T>({
	everyMs,
	fetcher,
	onAnswer,
	parse,
	skip = () => false,
	timeoutMs = ASK_TIMEOUT_MS,
	turn = () => 0,
	url,
}: {
	everyMs: number;
	fetcher: GoalsFetch;
	onAnswer: (answer: T | null) => void;
	parse: (answer: unknown) => T | null;
	skip?: () => boolean;
	timeoutMs?: number;
	/** Changes when a vote is answered: an answer asked for before that is
	 * older, and is dropped. */
	turn?: () => number;
	url: URL;
}): () => void {
	let stopped = false;
	let controller = new AbortController();
	const ask = () => {
		controller.abort();
		controller = new AbortController();
		const asked = turn();
		askCommunityGoals({
			fetcher,
			parse,
			signal: controller.signal,
			timeoutMs,
			url,
		}).then((answer) => {
			if (answer !== undefined && !stopped && asked === turn()) {
				onAnswer(answer);
			}
		});
	};
	ask();
	const timer = setInterval(() => {
		if (!skip()) {
			ask();
		}
	}, everyMs);
	return () => {
		stopped = true;
		clearInterval(timer);
		controller.abort();
	};
}
