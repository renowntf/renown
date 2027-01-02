"use client";

// One answer a screen asks the API for when it opens, with a way to ask
// again: after a failure the screen offers "Try again", and it asks by itself
// once the connection is back.

import { useCallback, useEffect, useState } from "react";

import { useLoadAgain } from "./use-load-again";

export type AskedLoad<T> =
	| { data: null; status: "loading" }
	| { data: T; status: "ready" }
	/** The API answered 404: nothing here (or nothing at all yet). */
	| { data: null; status: "missing" }
	/** The answer was refused or could not be read. */
	| { data: null; status: "error" }
	/** The request did not get through. */
	| { data: null; status: "offline" };

export type AskedStatus = AskedLoad<unknown>["status"];

/** Asks once. Answers null when `signal` called it off; never throws. */
export type Ask<T> = (signal: AbortSignal) => Promise<AskedLoad<T> | null>;

const LOADING = { data: null, status: "loading" } as const;

/** True when there is no answer, and only another try can bring one. */
export function loadFailed(status: AskedStatus): boolean {
	return status === "error" || status === "offline";
}

/** Asks again when the connection comes back, after a failure. */
export function useBackOnline(failed: boolean, retry: () => void): void {
	useEffect(() => {
		if (!failed) {
			return;
		}
		window.addEventListener("online", retry);
		return () => window.removeEventListener("online", retry);
	}, [failed, retry]);
}

/** The answer of `ask`, asked for when the screen opens and on `retry`.
 *  `ask` must be the same function on every render. */
export function useAsked<T>(ask: Ask<T>): AskedLoad<T> & { retry: () => void } {
	const [load, setLoad] = useState<AskedLoad<T>>(LOADING);
	const [turn, setTurn] = useState(0);
	const retry = useCallback(() => {
		setLoad(LOADING);
		setTurn((before) => before + 1);
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: another turn asks again
	useEffect(() => {
		const controller = new AbortController();
		ask(controller.signal)
			.then((answer) => {
				if (answer && !controller.signal.aborted) {
					setLoad(answer);
				}
			})
			.catch(() => {
				// `ask` answers every failure itself.
			});
		return () => controller.abort();
	}, [ask, turn]);

	useBackOnline(loadFailed(load.status), retry);
	useLoadAgain(retry);
	return { ...load, retry };
}
