"use client";

// Timed mission records, as the site asks the API for them. Every answer is
// read by a parser of `timer-view.ts`, so a malformed answer never reaches
// the screen. An API from before timed records answers 404: the screen then
// says the records open with the first servers, and shows no made-up times.

import { env } from "@renown/env/web";
import { useEffect, useState } from "react";

export type TimerLoad<T> =
	| { data: null; status: "loading" }
	| { data: T; status: "ready" }
	/** The API answered 404: no records here (or no records at all yet). */
	| { data: null; status: "missing" }
	/** The answer was refused or could not be read. */
	| { data: null; status: "error" }
	/** The request did not get through. */
	| { data: null; status: "offline" };

interface Settled<T> {
	load: TimerLoad<T>;
	path: string;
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
 * board does not blink empty between two pages.
 *
 * @param path The part after /api/renown/timer, or null to ask nothing.
 * @param first The answer to the first `path` the page came with
 * (records-seed.tsx): shown until the API's own answer, which is still asked.
 */
export function useTimerAnswer<T>(
	path: string | null,
	parse: (value: unknown) => T | null,
	first: T | null = null
): TimerLoad<T> & { previous: T | null } {
	const [settled, setSettled] = useState<Settled<T> | null>(() =>
		first === null || path === null
			? null
			: { load: { data: first, status: "ready" }, path }
	);
	const [previous, setPrevious] = useState<T | null>(null);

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
				setSettled({ load, path });
			})
			.catch(() => {
				// askTimer answers every failure itself.
			});
		return () => controller.abort();
	}, [path, parse]);

	if (path === null || settled?.path !== path) {
		return { data: null, previous, status: "loading" };
	}
	return { ...settled.load, previous };
}
