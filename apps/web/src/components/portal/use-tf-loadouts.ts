"use client";

// Many mercs' TF2 loadouts at once, by Steam id, for screens that stand a
// whole squad up (party, end of run, leaderboard podium). Each id is fetched
// once a page from GET /api/renown/loadout/player/:steamId and kept; a merc
// whose backpack is private, or an API without the route, gets no entry and
// wears stock.

import { env } from "@renown/env/web";
import type { TfLoadout } from "@renown/game-data";
import { useEffect, useState } from "react";

import { keptTfLoadouts } from "./tf-loadout-cache";
import { parseTfLoadout } from "./use-tf-loadout";

async function askLoadoutOf(steamId: string): Promise<TfLoadout | null> {
	const response = await fetch(
		new URL(
			`/api/renown/loadout/player/${encodeURIComponent(steamId)}`,
			env.NEXT_PUBLIC_SERVER_URL
		),
		{ credentials: "include" }
	);
	if (!response.ok) {
		throw new Error(`The loadout answered ${response.status}`);
	}
	const loadout = parseTfLoadout(await response.json());
	return loadout && !loadout.private ? loadout : null;
}

/** One merc's loadout, fetched once a page; null when there is none to show.
 * A look that failed is not kept, so the next screen asks again. */
export function tfLoadoutOf(steamId: string): Promise<TfLoadout | null> {
	const kept = keptTfLoadouts.get(steamId);
	if (kept) {
		return kept;
	}
	const asked: Promise<TfLoadout | null> = askLoadoutOf(steamId).catch(() => {
		if (keptTfLoadouts.get(steamId) === asked) {
			keptTfLoadouts.delete(steamId);
		}
		return null;
	});
	keptTfLoadouts.set(steamId, asked);
	return asked;
}

/**
 * The loadouts of these mercs, by Steam id, as they come in. Ids with no
 * loadout are left out of the map.
 */
export function useTfLoadouts(
	steamIds: readonly (string | null | undefined)[]
): ReadonlyMap<string, TfLoadout> {
	const key = [...new Set(steamIds.filter(Boolean) as string[])]
		.sort()
		.join(",");
	const [loadouts, setLoadouts] = useState<ReadonlyMap<string, TfLoadout>>(
		() => new Map()
	);
	useEffect(() => {
		if (!key) {
			setLoadouts(new Map());
			return;
		}
		let live = true;
		const ids = key.split(",");
		Promise.all(
			ids.map((id) => tfLoadoutOf(id).then((l) => [id, l] as const))
		).then((pairs) => {
			if (!live) {
				return;
			}
			const map = new Map<string, TfLoadout>();
			for (const [id, loadout] of pairs) {
				if (loadout) {
					map.set(id, loadout);
				}
			}
			setLoadouts(map);
		});
		return () => {
			live = false;
		};
	}, [key]);
	return loadouts;
}
