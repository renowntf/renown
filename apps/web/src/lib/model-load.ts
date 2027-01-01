// Model files for the 3D stages (the merc on a card, robots, the community
// boss, the podium, the squad lineup, the lobby map, the badge), each one
// downloaded with a few tries. A download that breaks off or answers a
// server error is tried again after a wait that grows each time, with some
// jitter so a page of stages does not ask again all at once. A stage that
// goes away aborts its download: that is not a failure, so it is neither
// tried again nor logged. Given a store (model-store.ts), a file is downloaded
// once a page; one that failed is not kept, so the "Load 3D" button downloads it
// afresh.
// The browser side of reporting is model-files.ts; this part is plain, so it
// is tested without a browser (model-load.test.ts).

import type { ModelStore } from "./model-store";

/** Downloads per file before the stage gives up on it. */
export const MODEL_TRIES = 3;
/** The wait before the second try; each later one is twice as long. */
export const MODEL_RETRY_MS = 600;
/** No wait is longer than this. */
const MAX_WAIT_MS = 5000;
/** Where a URL's path ends: its query or fragment. */
const PATH_END = /[?#]/;

/** HTTP answers worth asking again: timeouts, too many asks, server errors. */
function worthRetrying(status: number): boolean {
	return status === 408 || status === 429 || status >= 500;
}

/** One failed download, for the log. */
export interface ModelFailure {
	/** Which try failed, from 1. */
	attempt: number;
	/** The file's path on the site, without host or query. */
	file: string;
	/** True when no try is left: the stage gives up on the file. */
	final: boolean;
	/** Why: the HTTP status, or the browser's or parser's message. */
	reason: string;
	tries: number;
}

/** The log line of a failed try: the file, which try, and why. */
export function failureLine({
	attempt,
	file,
	final,
	reason,
	tries,
}: ModelFailure): string {
	const next = final ? "giving up" : "trying again";
	return `3D model download failed (try ${attempt} of ${tries}, ${next}): ${file}: ${reason}`;
}

/** A model file that did not load after every try. */
export class ModelLoadError extends Error {
	readonly file: string;
	readonly reason: string;
	readonly tries: number;

	constructor(file: string, reason: string, tries: number) {
		super(
			`3D model did not load after ${tries} ${tries === 1 ? "try" : "tries"}: ${file}: ${reason}`
		);
		this.name = "ModelLoadError";
		this.file = file;
		this.reason = reason;
		this.tries = tries;
	}
}

export function isModelLoadError(error: unknown): error is ModelLoadError {
	return error instanceof ModelLoadError;
}

/** An abort: the stage went away. Never a failure. */
export function isAbort(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		(error as { name?: unknown }).name === "AbortError"
	);
}

function abortError(): Error {
	const error = new Error("The 3D stage went away");
	error.name = "AbortError";
	return error;
}

/** The wait before try `attempt + 1`: twice as long each time, give or
 * take a quarter. */
export function retryWait(
	attempt: number,
	first: number = MODEL_RETRY_MS,
	random: () => number = Math.random
): number {
	const grown = first * 2 ** (attempt - 1);
	return Math.round(Math.min(grown, MAX_WAIT_MS) * (0.75 + random() * 0.5));
}

/** Waits `ms`, or rejects with an abort as soon as `signal` fires. */
export function abortableWait(ms: number, signal?: AbortSignal): Promise<void> {
	return new Promise((done, fail) => {
		if (signal?.aborted) {
			fail(abortError());
			return;
		}
		const stop = () => {
			clearTimeout(timer);
			fail(abortError());
		};
		const timer = setTimeout(() => {
			signal?.removeEventListener("abort", stop);
			done();
		}, ms);
		signal?.addEventListener("abort", stop, { once: true });
	});
}

/** The file's path for the log: no host, query or fragment. */
export function filePath(url: string): string {
	const bare = url.split(PATH_END, 1)[0] ?? url;
	try {
		return new URL(bare, "http://site.invalid").pathname;
	} catch {
		return bare.slice(0, 300);
	}
}

function reasonOf(error: unknown): string {
	if (error instanceof Error) {
		const name = error.name && error.name !== "Error" ? `${error.name}: ` : "";
		return `${name}${error.message}`.slice(0, 300);
	}
	return String(error).slice(0, 300);
}

/** A download that answered: worth another try or not. */
class HttpError extends Error {
	readonly retry: boolean;

	constructor(status: number, statusText: string) {
		super(`HTTP ${status}${statusText ? ` ${statusText}` : ""}`);
		this.name = "HttpError";
		this.retry = worthRetrying(status);
	}
}

/** The file's bytes, in one try. */
export async function downloadFile(
	url: string,
	signal?: AbortSignal,
	fetchFile: typeof fetch = fetch
): Promise<ArrayBuffer> {
	const answer = await fetchFile(url, { signal });
	if (!answer.ok) {
		throw new HttpError(answer.status, answer.statusText);
	}
	return answer.arrayBuffer();
}

export interface ModelLoadOptions {
	/** For tests: the download, the wait and the jitter. */
	fetchFile?: typeof fetch;
	firstWaitMs?: number;
	random?: () => number;
	/** Told about each failed try (model-files.ts logs them). */
	report?: (failure: ModelFailure) => void;
	/** Fires when the stage goes away: the download stops, unlogged. */
	signal?: AbortSignal;
	/** Files kept for the page: asked first, in place of `fetchFile`. */
	store?: ModelStore;
	tries?: number;
	wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

/**
 * Downloads `url` and hands its bytes to `parse`, trying again on a broken
 * download, a server error or a file that does not parse (a download cut
 * short). Rejects with a ModelLoadError once every try failed, or with the
 * abort when `signal` fires.
 */
export async function loadModelFile<T>(
	url: string,
	parse: (bytes: ArrayBuffer) => Promise<T>,
	options: ModelLoadOptions = {}
): Promise<T> {
	const {
		fetchFile = fetch,
		firstWaitMs = MODEL_RETRY_MS,
		random = Math.random,
		report,
		signal,
		store,
		tries = MODEL_TRIES,
		wait = abortableWait,
	} = options;
	const file = filePath(url);
	let reason = "";
	for (let attempt = 1; attempt <= tries; attempt += 1) {
		if (signal?.aborted) {
			throw abortError();
		}
		let retry = true;
		try {
			// biome-ignore lint/performance/noAwaitInLoops: each try waits on the last.
			const bytes = await (store
				? store.get(url, signal)
				: downloadFile(url, signal, fetchFile));
			return await parse(bytes);
		} catch (error) {
			if (isAbort(error) || signal?.aborted) {
				throw abortError();
			}
			// A file cut short does not parse: the next try downloads it again.
			store?.drop(url);
			reason = reasonOf(error);
			retry = !(error instanceof HttpError) || error.retry;
		}
		const final = attempt === tries || !retry;
		report?.({ attempt, file, final, reason, tries });
		if (final) {
			throw new ModelLoadError(file, reason, attempt);
		}
		await wait(retryWait(attempt, firstWaitMs, random), signal);
	}
	throw new ModelLoadError(file, reason, tries);
}
