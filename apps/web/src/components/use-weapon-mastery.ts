"use client";

// Weapon mastery from the API: your own (`GET /api/renown/weapons`, signed
// in) and another merc's (`GET /api/renown/weapons/player/:steamId`). Null
// while unknown or when the API has no answer, and every section that reads
// it then stays hidden.

import { env } from "@renown/env/web";
import { useEffect, useState } from "react";

import {
	parseWeaponMastery,
	type WeaponMasteryAnswer,
} from "./weapon-mastery-view";

/** The answer, and whether the fetch has finished (null and done: none). */
export interface WeaponMasteryLoad {
	answer: WeaponMasteryAnswer | null;
	done: boolean;
}

function useWeaponAnswer(
	path: string | null,
	credentials: RequestCredentials
): WeaponMasteryLoad {
	const [load, setLoad] = useState<WeaponMasteryLoad>({
		answer: null,
		done: false,
	});
	useEffect(() => {
		if (!path) {
			setLoad({ answer: null, done: true });
			return;
		}
		const controller = new AbortController();
		fetch(new URL(path, env.NEXT_PUBLIC_SERVER_URL), {
			cache: "no-store",
			credentials,
			signal: controller.signal,
		})
			.then((response) => (response.ok ? response.json() : null))
			.then((value: unknown) =>
				setLoad({ answer: parseWeaponMastery(value), done: true })
			)
			.catch(() => {
				// No answer: the weapon mastery sections stay hidden.
				if (!controller.signal.aborted) {
					setLoad({ answer: null, done: true });
				}
			});
		return () => controller.abort();
	}, [path, credentials]);
	return load;
}

/** The signed-in merc's weapon mastery. */
export function useWeaponMastery(
	authenticated: boolean
): WeaponMasteryAnswer | null {
	return useWeaponAnswer(
		authenticated ? "/api/renown/weapons" : null,
		"include"
	).answer;
}

/** Another merc's weapon mastery, for their public page. */
export function usePlayerWeaponMastery(
	steamId: string | null
): WeaponMasteryLoad {
	return useWeaponAnswer(
		steamId
			? `/api/renown/weapons/player/${encodeURIComponent(steamId)}`
			: null,
		"omit"
	);
}
