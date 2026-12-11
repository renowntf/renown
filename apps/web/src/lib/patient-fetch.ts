// A fetch that cannot hang. Each try of a read (GET or HEAD) gets
// FETCH_TIMEOUT_MS; a try that throws, runs out of time or gets a 502, 503
// or 504 is tried again after each of RETRY_DELAYS_MS, so three tries in
// all. The timer races the request, so even a fetch that never settles and
// ignores its signal ends. After the last try the caller gets the last
// answer or a FetchTimeoutError, and can show an error with a way to retry.
//
// Writes (POST and the rest) go through untouched: they are never sent
// twice, and some (a Polar checkout) are slow on purpose.
//
// Used by the auth client (the session check behind the masthead's
// "Checking Steam") and by the Items page's robot heads.

export const FETCH_TIMEOUT_MS = 8000;
export const RETRY_DELAYS_MS: readonly number[] = [500, 1500];

const RETRY_STATUSES = new Set([502, 503, 504]);

type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface PatientFetchOptions {
	/** The fetch to wrap; the browser's by default. */
	fetch?: Fetch;
	retryDelaysMs?: readonly number[];
	timeoutMs?: number;
}

/** A try that ran out of time. */
export class FetchTimeoutError extends Error {
	constructor(timeoutMs: number) {
		super(`The server did not answer within ${Math.round(timeoutMs / 1000)} seconds.`);
		this.name = "TimeoutError";
	}
}

function methodOf(input: string | URL | Request, init?: RequestInit): string {
	return (
		init?.method ?? (input instanceof Request ? input.method : "GET")
	).toUpperCase();
}

function abortReason(signal: AbortSignal): unknown {
	return signal.reason ?? new DOMException("The request was aborted.", "AbortError");
}

/** One try: the request against its timer and the caller's signal. */
function attempt(
	fetchImpl: Fetch,
	input: string | URL | Request,
	init: RequestInit | undefined,
	timeoutMs: number
): Promise<Response> {
	const outer = init?.signal ?? undefined;
	if (outer?.aborted) {
		return Promise.reject(abortReason(outer));
	}
	const controller = new AbortController();
	return new Promise<Response>((resolve, reject) => {
		const onAbort = () => {
			controller.abort(abortReason(outer as AbortSignal));
			reject(abortReason(outer as AbortSignal));
		};
		const timer = setTimeout(() => {
			const error = new FetchTimeoutError(timeoutMs);
			controller.abort(error);
			reject(error);
		}, timeoutMs);
		outer?.addEventListener("abort", onAbort, { once: true });
		fetchImpl(input, { ...init, signal: controller.signal })
			.then(resolve, reject)
			.finally(() => {
				clearTimeout(timer);
				outer?.removeEventListener("abort", onAbort);
			});
	});
}

function pause(ms: number, signal: AbortSignal | undefined): Promise<void> {
	return new Promise((resolve, reject) => {
		if (signal?.aborted) {
			reject(abortReason(signal));
			return;
		}
		const timer = setTimeout(() => {
			signal?.removeEventListener("abort", onAbort);
			resolve();
		}, ms);
		function onAbort() {
			clearTimeout(timer);
			reject(abortReason(signal as AbortSignal));
		}
		signal?.addEventListener("abort", onAbort, { once: true });
	});
}

export function patientFetch(options: PatientFetchOptions = {}): Fetch {
	const fetchImpl: Fetch =
		options.fetch ?? ((input, init) => globalThis.fetch(input, init));
	const timeoutMs = options.timeoutMs ?? FETCH_TIMEOUT_MS;
	const delays = options.retryDelaysMs ?? RETRY_DELAYS_MS;
	return async (input, init) => {
		const method = methodOf(input, init);
		if (method !== "GET" && method !== "HEAD") {
			return fetchImpl(input, init);
		}
		const signal = init?.signal ?? undefined;
		let lastError: unknown = null;
		for (let tries = 0; tries <= delays.length; tries++) {
			if (tries > 0) {
				await pause(delays[tries - 1] ?? 0, signal);
			}
			try {
				const response = await attempt(fetchImpl, input, init, timeoutMs);
				if (!RETRY_STATUSES.has(response.status) || tries === delays.length) {
					return response;
				}
				response.body?.cancel().catch(() => undefined);
			} catch (error) {
				// The caller gave up: no more tries.
				if (signal?.aborted) {
					throw error;
				}
				lastError = error;
			}
		}
		throw lastError;
	};
}
