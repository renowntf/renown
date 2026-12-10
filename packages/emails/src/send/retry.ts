// When to try a send again, and how long to wait. Our useSend has no tight
// API limit and drains its queue at about 10 mails a second, so a 429 or a
// 5xx is rare and short: wait as long as Retry-After says (capped), else back
// off exponentially with jitter so parallel senders spread out.

/** Tries per send, the first one included. */
export const MAX_ATTEMPTS = 3;
const BASE_BACKOFF_MS = 500;
/** Longest wait between two tries, Retry-After included. */
export const MAX_BACKOFF_MS = 5000;
const MS_PER_SECOND = 1000;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_SERVER_ERROR = 500;

/**
 * 429 and 5xx are worth another try. Every other status is final: 400 is a
 * bad request, 401 a bad key, and 403 a sender outside the key's domain.
 */
export function isRetryableStatus(status: number): boolean {
	return status === HTTP_TOO_MANY_REQUESTS || status >= HTTP_SERVER_ERROR;
}

/**
 * Retry-After in milliseconds: seconds ("2") or an HTTP date. Null when the
 * header is missing or unreadable.
 */
export function retryAfterMs(
	header: string | null,
	now: number = Date.now()
): number | null {
	if (!header) {
		return null;
	}
	const seconds = Number(header);
	if (Number.isFinite(seconds) && seconds >= 0) {
		return seconds * MS_PER_SECOND;
	}
	const at = Date.parse(header);
	return Number.isNaN(at) ? null : Math.max(0, at - now);
}

/**
 * The wait before try `attempt + 1` (attempts count from 1): Retry-After when
 * the provider sent one, else 500 ms, 1 s, ... with up to 50% jitter on top,
 * never more than MAX_BACKOFF_MS.
 */
export function backoffMs(
	attempt: number,
	retryAfter: number | null,
	random: () => number = Math.random
): number {
	if (retryAfter !== null) {
		return Math.min(retryAfter, MAX_BACKOFF_MS);
	}
	const base = BASE_BACKOFF_MS * 2 ** (attempt - 1);
	const jitter = base * 0.5 * random();
	return Math.min(Math.round(base + jitter), MAX_BACKOFF_MS);
}

export function defaultSleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
