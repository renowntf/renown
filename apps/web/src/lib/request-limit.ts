// The time limit of a request to the API. A phone that changes networks can
// leave one hanging for minutes: a button then stays busy, and a poll that
// waits for its answer never asks again (#789).

/** A request without an answer for this long is given up on. */
export const REQUEST_TIMEOUT_MS = 10_000;

/**
 * The signal of a request: aborted with `signal` (the screen went away), or
 * after the time limit. The request then fails with a TimeoutError, not an
 * AbortError. The API may have done what was asked all the same: never send
 * a change again by itself, ask for the state instead.
 */
export function limited(signal?: AbortSignal): AbortSignal {
	const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
	return signal ? AbortSignal.any([signal, timeout]) : timeout;
}
