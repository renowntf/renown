// One API answer shared by every part of the page that reads it: asked on
// the first watch, asked again on a later watch once 30 seconds old, so a
// board's first row shows up on the next screen with no reload. Nothing is
// known until a read succeeds: a failed read, also one after an earlier
// answer, makes the answer unanswered again, and the boards that wait on it
// stay hidden. While a part of the page still watches, a failed read is
// tried again by itself (soon once, then at the keep's pace), so one lost
// request does not leave the page closed until the next screen. Only the
// latest read decides: a slow older one that ends after it is dropped.

import { env } from "@renown/env/web";
import { BOARD_GATE_KEEP_MS } from "@renown/game-data";
import { useSyncExternalStore } from "react";

import { useSeeded } from "./answer-seed";

/** How soon a failed read is tried again the first time, in ms. */
export const SHARED_RETRY_SOON_MS = 5000;

export interface SharedAnswer<T> {
	/** True once a read has succeeded. */
	answered: boolean;
	value: T;
}

export interface SharedRead<T> {
	/** Asks now, for a "Try again"; until it answers nothing is failed. */
	again: () => void;
	/** True while nothing is known because the last read got no answer. */
	failed: () => boolean;
	/** Forgets the answer, so the next watch asks again (tests). */
	forget: () => void;
	get: () => SharedAnswer<T>;
	/** Starts from an answer of this read the page came with
	 *  (records-seed.tsx), while nothing has been asked yet. The first watch
	 *  still asks. */
	start: (answer: SharedAnswer<unknown>) => void;
	/** The answer before any read: the server's HTML and the first paint. */
	readonly unanswered: SharedAnswer<T>;
	watch: (listener: () => void) => () => void;
}

/** A shared read of one API path; `parse` turns the body into the answer. */
export function sharedRead<T>(
	path: string,
	parse: (body: unknown) => T,
	fallback: T
): SharedRead<T> {
	const unanswered: SharedAnswer<T> = { answered: false, value: fallback };
	let current = unanswered;
	let askedAt: number | null = null;
	/** The number of the latest read: only its result is taken. */
	let asks = 0;
	/** Failed reads in a row. */
	let failures = 0;
	let retry: ReturnType<typeof setTimeout> | null = null;
	const listeners = new Set<() => void>();

	function tell() {
		for (const listener of listeners) {
			listener();
		}
	}

	function publish(next: SharedAnswer<T>) {
		current = next;
		tell();
	}

	function ask() {
		const now = Date.now();
		if (askedAt !== null && now - askedAt < BOARD_GATE_KEEP_MS) {
			return;
		}
		askedAt = now;
		asks += 1;
		const mine = asks;
		fetch(new URL(path, env.NEXT_PUBLIC_SERVER_URL), { credentials: "omit" })
			.then((response) => (response.ok ? response.json() : Promise.reject()))
			.then((body: unknown) => {
				if (mine === asks) {
					const value = parse(body);
					failures = 0;
					publish({ answered: true, value });
				}
			})
			.catch(() => {
				if (mine !== asks) {
					return;
				}
				// No answer: nothing is known now, so the boards close (fail
				// closed). The next watch asks again, and so does a timer
				// while somebody still watches.
				askedAt = null;
				failures += 1;
				publish(unanswered);
				retryLater();
			});
	}

	function stopRetry() {
		if (retry !== null) {
			clearTimeout(retry);
			retry = null;
		}
	}

	function retryLater() {
		if (retry !== null || listeners.size === 0) {
			return;
		}
		retry = setTimeout(
			() => {
				retry = null;
				if (listeners.size > 0) {
					ask();
				}
			},
			failures > 1 ? BOARD_GATE_KEEP_MS : SHARED_RETRY_SOON_MS
		);
	}

	return {
		again() {
			askedAt = null;
			failures = 0;
			stopRetry();
			tell();
			ask();
		},
		failed: () => failures > 0 && !current.answered,
		forget() {
			current = unanswered;
			askedAt = null;
			// A read still out belongs to the forgotten answer.
			asks += 1;
			failures = 0;
			stopRetry();
		},
		get: () => current,
		start(answer) {
			if (askedAt === null && failures === 0 && !current.answered) {
				current = answer as SharedAnswer<T>;
			}
		},
		unanswered,
		watch(listener) {
			listeners.add(listener);
			ask();
			return () => {
				listeners.delete(listener);
				if (listeners.size === 0) {
					stopRetry();
				}
			};
		},
	};
}

const NOTHING: SharedRead<null> = {
	again: () => undefined,
	failed: () => false,
	forget: () => undefined,
	get: () => NOTHING.unanswered,
	start: () => undefined,
	unanswered: { answered: false, value: null },
	watch: () => () => undefined,
};

/** True while `read` has no answer because the last ask of it failed. */
export function useSharedFailed(read: SharedRead<unknown> | null): boolean {
	const shared = read ?? NOTHING;
	return useSyncExternalStore(shared.watch, shared.failed, () => false);
}

/** How far a shared read is, for a screen that shows its wait. */
export function sharedLoad(
	read: SharedRead<unknown> | null,
	answered: boolean,
	failed: boolean
): { retry: () => void; status: "error" | "loading" | "ready" } {
	const retry = (read ?? NOTHING).again;
	if (answered) {
		return { retry, status: "ready" };
	}
	return { retry, status: failed ? "error" : "loading" };
}

/** The shared answer of `read`, or an unanswered null for no read. */
export function useShared<T>(read: SharedRead<T>): SharedAnswer<T>;
export function useShared<T>(
	read: SharedRead<T> | null
): SharedAnswer<T | null>;
export function useShared<T>(
	read: SharedRead<T> | null
): SharedAnswer<T | null> {
	const shared: SharedRead<T | null> = read ?? NOTHING;
	const seeded = useSeeded(shared);
	return useSyncExternalStore(
		shared.watch,
		shared.get,
		() => seeded ?? shared.unanswered
	);
}
