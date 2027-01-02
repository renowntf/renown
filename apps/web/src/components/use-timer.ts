"use client";

// Timed mission records, as the site asks the API for them. Every answer is
// read by a parser of `timer-view.ts`, so a malformed answer never reaches
// the screen. An API from before timed records answers 404: the screen then
// says the records open with the first servers, and shows no made-up times.

import { env } from "@renown/env/web";
import { useCallback, useEffect, useState } from "react";

import { type AskedLoad, loadFailed, useBackOnline } from "./use-asked";
import { useLoadAgain } from "./use-load-again";

/** "missing" is a 404: no records here (or no records at all yet). */
export type TimerLoad<T> = AskedLoad<T>;

export interface Settled<T> {
	load: TimerLoad<T>;
	path: string;
}

/** What to keep of two answers: an ask that failed does not take away the
 *  answer the screen already has for the same path. */
export function settleLoad<T>(
	before: Settled<T> | null,
	next: Settled<T>
): Settled<T> {
	return before?.path === next.path &&
		before.load.status === "ready" &&
		loadFailed(next.load.status)
		? before
		: next;
}

/** Asks the API once and reads the answer. Never throws. */
async function askTimer<T>(
	path: string,
	parse: (value: unknown) => T | null,
	signal: AbortSignal
): Promise<TimerLoad<T> | null> {
	let response: Response;
	try {
		response = await fetch(
			new URL(`/api/renown/timer${path}`, env.NEXT_PUBLIC_SERVER_URL),
			{ cache: "no-store", credentials: "include", signal }
		);
	} catch (error) {
		if (error instanceof Error && error.name === "AbortError") {
			return null;
		}
		return {
			data: null,
			status: error instanceof TypeError ? "offline" : "error",
		};
	}
	if (response.status === 404) {
		return { data: null, status: "missing" };
	}
	const answer: unknown = await response.json().catch(() => null);
	const data = response.ok ? parse(answer) : null;
	return data === null
		? { data: null, status: "error" }
		: { data, status: "ready" };
}

/**
 * One records answer, asked for again whenever `path` changes. While a new
 * path loads, the answer of the last one stays readable as `previous`, so a
 * board does not blink empty between two pages. `retry` asks the same path
 * again after a failure, which the hook also does by itself once the
 * connection is back.
 *
 * @param path The part after /api/renown/timer, or null to ask nothing.
 * @param first The answer to the first `path` the page came with
 * (records-seed.tsx): shown until the API's own answer, which is still asked.
 */
export function useTimerAnswer<T>(
	path: string | null,
	parse: (value: unknown) => T | null,
	first: T | null = null
): TimerLoad<T> & { previous: T | null; retry: () => void } {
	const [settled, setSettled] = useState<Settled<T> | null>(() =>
		first === null || path === null
			? null
			: { load: { data: first, status: "ready" }, path }
	);
	const [previous, setPrevious] = useState<T | null>(null);
	const [turn, setTurn] = useState(0);
	const retry = useCallback(() => {
		setSettled((now) => (now && loadFailed(now.load.status) ? null : now));
		setTurn((before) => before + 1);
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: another turn asks again
	useEffect(() => {
		if (path === null) {
			return;
		}
		const controller = new AbortController();
		askTimer(path, parse, controller.signal)
			.then((load) => {
				if (!load || controller.signal.aborted) {
					return;
				}
				if (load.status === "ready") {
					setPrevious(load.data);
				}
				setSettled((before) => settleLoad(before, { load, path }));
			})
			.catch(() => {
				// askTimer answers every failure itself.
			});
		return () => controller.abort();
	}, [path, parse, turn]);

	const current = path !== null && settled?.path === path ? settled.load : null;
	useBackOnline(current !== null && loadFailed(current.status), retry);
	useLoadAgain(retry);
	return current
		? { ...current, previous, retry }
		: { data: null, previous, retry, status: "loading" };
}
