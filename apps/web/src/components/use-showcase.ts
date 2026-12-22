"use client";

// A merc's profile showcase: six slots of keys (see game-data showcase.ts).
// Your own: `GET /api/renown/showcase`, saved with `PUT { slots }`. Another
// merc's: `GET /api/renown/showcase/player/:steamId`. Your own answer also
// lists `choices`, everything the API lets you feature, so the picker offers
// only what a save keeps. Until the API has a showcase, your own is kept in
// this browser so the shelf still works.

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

/** What a save did: ok false when nothing was saved. */
export interface ShowcaseSaveResult {
	ok: boolean;
	/** Keys the API would not keep: not on the merc's record. */
	refused: string[];
}

/** Your own showcase, and a way to save it. */
export function useMyShowcase(authenticated: boolean): {
	/** Everything the API lets you feature; null when it did not say. */
	choices: readonly string[] | null;
	save: (slots: readonly string[]) => Promise<ShowcaseSaveResult>;
	slots: readonly string[];
	/** True when the API keeps it; false when it lives in this browser. */
	synced: boolean;
} {
	const [slots, setSlots] = useState<readonly string[]>([]);
	const [choices, setChoices] = useState<readonly string[] | null>(null);
	const [synced, setSynced] = useState(false);

	useEffect(() => {
		if (!authenticated) {
			setSlots([]);
			setChoices(null);
			return;
		}
		const controller = new AbortController();
		fetch(new URL("/api/renown/showcase", env.NEXT_PUBLIC_SERVER_URL), {
			cache: "no-store",
			credentials: "include",
			signal: controller.signal,
		})
			.then((response) => (response.ok ? response.json() : null))
			.then((answer: unknown) => {
				const served = slotsOf(answer);
				setSynced(served !== null);
				setSlots(served ?? readLocal());
				setChoices(keysOf(answer, "choices"));
			})
			.catch(() => {
				if (!controller.signal.aborted) {
					setSlots(readLocal());
				}
			});
		return () => controller.abort();
	}, [authenticated]);

	const save = useCallback(
		async (next: readonly string[]): Promise<ShowcaseSaveResult> => {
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
				setSlots(served);
				setSynced(true);
				setChoices((current) => keysOf(answer, "choices") ?? current);
				return { ok: true, refused: keysOf(answer, "refused") ?? [] };
			}
			if (synced || status !== 404) {
				// The API keeps showcases but did not save this one.
				return { ok: false, refused: [] };
			}
			// No showcase on this API: keep it in this browser.
			setSlots(clean);
			try {
				localStorage.setItem(LOCAL_KEY, JSON.stringify(clean));
			} catch {
				// No storage: the shelf still shows until the page reloads.
			}
			return { ok: true, refused: [] };
		},
		[synced]
	);

	return { choices, save, slots, synced };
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
