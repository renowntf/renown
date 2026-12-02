"use client";

// A merc's profile showcase: six slots of keys (see game-data showcase.ts).
// Your own: `GET /api/renown/showcase`, saved with `PUT { slots }`. Another
// merc's: `GET /api/renown/showcase/player/:steamId`. Until the API has a
// showcase, your own is kept in this browser so the shelf still works.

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

/** Your own showcase, and a way to save it. */
export function useMyShowcase(authenticated: boolean): {
	save: (slots: readonly string[]) => Promise<boolean>;
	slots: readonly string[];
	/** True when the API keeps it; false when it lives in this browser. */
	synced: boolean;
} {
	const [slots, setSlots] = useState<readonly string[]>([]);
	const [synced, setSynced] = useState(false);

	useEffect(() => {
		if (!authenticated) {
			setSlots([]);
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
			})
			.catch(() => {
				if (!controller.signal.aborted) {
					setSlots(readLocal());
				}
			});
		return () => controller.abort();
	}, [authenticated]);

	const save = useCallback(async (next: readonly string[]) => {
		const clean = cleanShowcase(next);
		setSlots(clean);
		try {
			localStorage.setItem(LOCAL_KEY, JSON.stringify(clean));
		} catch {
			// No storage: the shelf still shows until the page reloads.
		}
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
			const served = response.ok ? slotsOf(await response.json()) : null;
			if (served) {
				setSlots(served);
				setSynced(true);
			}
			return true;
		} catch {
			return true;
		}
	}, []);

	return { save, slots, synced };
}

/** Another merc's showcase, for their profile. Null while unknown. */
export function usePlayerShowcase(steamId: string | null): string[] | null {
	const [slots, setSlots] = useState<string[] | null>(null);
	useEffect(() => {
		if (!steamId) {
			setSlots(null);
			return;
		}
		const controller = new AbortController();
		fetch(
			new URL(
				`/api/renown/showcase/player/${encodeURIComponent(steamId)}`,
				env.NEXT_PUBLIC_SERVER_URL
			),
			{ cache: "no-store", signal: controller.signal }
		)
			.then((response) => (response.ok ? response.json() : null))
			.then((answer: unknown) => setSlots(slotsOf(answer)))
			.catch(() => {
				// No showcase to show.
			});
		return () => controller.abort();
	}, [steamId]);
	return slots;
}
