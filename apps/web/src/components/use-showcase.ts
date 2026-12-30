"use client";

// A merc's profile showcase: six slots of keys (see game-data showcase.ts).
// Your own: `GET /api/renown/showcase`, saved with `PUT { slots }`. Another
// merc's: `GET /api/renown/showcase/player/:steamId`. Your own answer also
// lists `choices`, everything the API lets you feature, so the picker offers
// only what a save keeps. An API without a showcase answers 404: your own is
// kept in this browser then, so the shelf still works. Any other answer is a
// failure, and nothing is saved over a showcase that did not load.

import { env } from "@renown/env/web";
import { cleanShowcase } from "@renown/game-data";
import { useCallback, useEffect, useState } from "react";

const LOCAL_KEY = "renown:showcase";

function readLocal(): string[] {
	try {
		const raw = localStorage.getItem(LOCAL_KEY);
		return raw ? cleanShowcase(JSON.parse(raw) as unknown[]) : [];
	} catch {
		return [];
	}
}

function slotsOf(answer: unknown): string[] | null {
	const slots = (answer as { slots?: unknown } | null)?.slots;
	return Array.isArray(slots) ? cleanShowcase(slots) : null;
}

function keysOf(
	answer: unknown,
	field: "choices" | "refused"
): string[] | null {
	const keys = (answer as Record<string, unknown> | null)?.[field];
	return Array.isArray(keys)
		? keys.filter((key): key is string => typeof key === "string")
		: null;
}

export type ShowcaseStatus = "failed" | "loading" | "ready";

/** Your showcase as a page knows it. */
export interface MyShowcaseLoad {
	/** Everything the API lets you feature; null when it did not say. */
	choices: readonly string[] | null;
	slots: readonly string[];
	status: ShowcaseStatus;
	/** True when the API keeps it; false when it lives in this browser. */
	synced: boolean;
}

const LOADING: MyShowcaseLoad = {
	choices: null,
	slots: [],
	status: "loading",
	synced: false,
};

/** What an answer to `GET /api/renown/showcase` means. The status is 0 when
 * none came. */
export function readMyShowcase(
	httpStatus: number,
	answer: unknown
): MyShowcaseLoad {
	const slots = httpStatus === 200 ? slotsOf(answer) : null;
	if (slots) {
		return {
			choices: keysOf(answer, "choices"),
			slots,
			status: "ready",
			synced: true,
		};
	}
	return httpStatus === 404
		? { ...LOADING, slots: readLocal(), status: "ready" }
		: { ...LOADING, status: "failed" };
}

/** What a save did: ok false when nothing was saved. */
export interface ShowcaseSaveResult {
	ok: boolean;
	/** Keys the API would not keep: not on the merc's record. */
	refused: string[];
}

/** Your own showcase, and a way to save it. */
export function useMyShowcase(authenticated: boolean): MyShowcaseLoad & {
	/** Asks again after a failure. */
	retry: () => void;
	save: (slots: readonly string[]) => Promise<ShowcaseSaveResult>;
} {
	const [load, setLoad] = useState<MyShowcaseLoad>(LOADING);
	const [turn, setTurn] = useState(0);
	const retry = useCallback(() => setTurn((count) => count + 1), []);
	const { status: loaded, synced } = load;

	// biome-ignore lint/correctness/useExhaustiveDependencies: turn asks again
	useEffect(() => {
		setLoad(LOADING);
		if (!authenticated) {
			return;
		}
		const controller = new AbortController();
		fetch(new URL("/api/renown/showcase", env.NEXT_PUBLIC_SERVER_URL), {
			cache: "no-store",
			credentials: "include",
			signal: controller.signal,
		})
			.then(async (response) =>
				readMyShowcase(
					response.status,
					response.ok ? await response.json() : null
				)
			)
			.catch(() => readMyShowcase(0, null))
			.then((next) => {
				if (!controller.signal.aborted) {
					setLoad(next);
				}
			});
		return () => controller.abort();
	}, [authenticated, turn]);

	const save = useCallback(
		async (next: readonly string[]): Promise<ShowcaseSaveResult> => {
			if (loaded !== "ready") {
				return { ok: false, refused: [] };
			}
			const clean = cleanShowcase(next);
			let answer: unknown = null;
			let status = 0;
			try {
				const response = await fetch(
					new URL("/api/renown/showcase", env.NEXT_PUBLIC_SERVER_URL),
					{
						body: JSON.stringify({ slots: clean }),
						credentials: "include",
						headers: { "content-type": "application/json" },
						method: "PUT",
					}
				);
				({ status } = response);
				answer = response.ok ? await response.json() : null;
			} catch {
				// No answer: the API is out of reach.
			}
			const served = slotsOf(answer);
			if (served) {
				// The shelf shows what the API kept, never more.
				setLoad((current) => ({
					choices: keysOf(answer, "choices") ?? current.choices,
					slots: served,
					status: "ready",
					synced: true,
				}));
				return { ok: true, refused: keysOf(answer, "refused") ?? [] };
			}
			if (synced || status !== 404) {
				// The API keeps showcases but did not save this one.
				return { ok: false, refused: [] };
			}
			// No showcase on this API: keep it in this browser.
			setLoad((current) => ({ ...current, slots: clean }));
			try {
				localStorage.setItem(LOCAL_KEY, JSON.stringify(clean));
			} catch {
				// No storage: the shelf still shows until the page reloads.
			}
			return { ok: true, refused: [] };
		},
		[loaded, synced]
	);

	return { ...load, retry, save };
}

/** Another merc's showcase, for their profile: null while unknown or when
 *  the API has none, and whether the fetch has finished. */
export function usePlayerShowcase(steamId: string): {
	done: boolean;
	slots: string[] | null;
} {
	const [load, setLoad] = useState<{
		slots: string[] | null;
		steamId: string;
	} | null>(null);
	useEffect(() => {
		const controller = new AbortController();
		fetch(
			new URL(
				`/api/renown/showcase/player/${encodeURIComponent(steamId)}`,
				env.NEXT_PUBLIC_SERVER_URL
			),
			{ cache: "no-store", signal: controller.signal }
		)
			.then((response) => (response.ok ? response.json() : null))
			.then((answer: unknown) => setLoad({ slots: slotsOf(answer), steamId }))
			.catch(() => {
				// No showcase to show.
				if (!controller.signal.aborted) {
					setLoad({ slots: null, steamId });
				}
			});
		return () => controller.abort();
	}, [steamId]);
	const done = load?.steamId === steamId;
	return { done, slots: done ? (load?.slots ?? null) : null };
}
