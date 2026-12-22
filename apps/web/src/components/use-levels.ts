"use client";

// Class, weapon and career levels from the API: your own
// (`GET /api/renown/levels`, signed in) and another merc's
// (`GET /api/renown/levels/player/:steamId`). Null while unknown or when the
// API has no answer, and every section that reads it then stays hidden.
//
// The Loadout tiles, the weapon panel and the record all read the same
// answer, so one fetch per route is shared for a short while.

import { env } from "@renown/env/web";
import { type LevelsAnswer, parseLevels } from "@renown/game-data";
import { useEffect, useState } from "react";

const KEEP_MS = 30_000;

interface Shared {
	at: number;
	promise: Promise<LevelsAnswer | null>;
}

const shared = new Map<string, Shared>();

function loadLevels(
	path: string,
	credentials: RequestCredentials
): Promise<LevelsAnswer | null> {
	const key = `${credentials}:${path}`;
	const known = shared.get(key);
	if (known && Date.now() - known.at < KEEP_MS) {
		return known.promise;
	}
	const promise = fetch(new URL(path, env.NEXT_PUBLIC_SERVER_URL), {
		cache: "no-store",
		credentials,
	})
		.then((response) => (response.ok ? response.json() : null))
		.then((value: unknown) => parseLevels(value))
		.catch(() => {
			// No answer: the level sections stay hidden. Try again next time.
			shared.delete(key);
			return null;
		});
	shared.set(key, { at: Date.now(), promise });
	return promise;
}

/** The answer, and whether the fetch has finished (null and done: none). */
export interface LevelsLoad {
	answer: LevelsAnswer | null;
	done: boolean;
}

function useLevelsAnswer(
	path: string | null,
	credentials: RequestCredentials
): LevelsLoad {
	const [load, setLoad] = useState<LevelsLoad>({ answer: null, done: false });
	useEffect(() => {
		if (!path) {
			setLoad({ answer: null, done: true });
			return;
		}
		let live = true;
		setLoad((current) =>
			current.done ? { answer: null, done: false } : current
		);
		loadLevels(path, credentials).then((value) => {
			if (live) {
				setLoad({ answer: value, done: true });
			}
		});
		return () => {
			live = false;
		};
	}, [path, credentials]);
	return load;
}

/** The signed-in merc's levels, and whether they have loaded. */
export function useLevelsLoad(authenticated: boolean): LevelsLoad {
	return useLevelsAnswer(
		authenticated ? "/api/renown/levels" : null,
		"include"
	);
}

/** The signed-in merc's levels. */
export function useLevels(authenticated: boolean): LevelsAnswer | null {
	return useLevelsLoad(authenticated).answer;
}

/** Another merc's levels, and whether they have loaded. */
export function usePlayerLevelsLoad(steamId: string | null): LevelsLoad {
	return useLevelsAnswer(
		steamId ? `/api/renown/levels/player/${encodeURIComponent(steamId)}` : null,
		"omit"
	);
}

/** Another merc's levels, for their public page. */
export function usePlayerLevels(steamId: string | null): LevelsAnswer | null {
	return usePlayerLevelsLoad(steamId).answer;
}
