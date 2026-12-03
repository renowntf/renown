"use client";

// Many mercs' TF2 loadouts at once, by Steam id, for screens that stand a
// whole squad up (party, end of run, leaderboard podium). Each id is fetched
// once a page from GET /api/renown/loadout/player/:steamId and kept; a merc
// whose backpack is private, or an API without the route, gets no entry and
// wears stock.

import { env } from "@renown/env/web";
import type { TfLoadout } from "@renown/game-data";
import { useEffect, useState } from "react";

import { parseTfLoadout } from "./use-tf-loadout";

const cache = new Map<string, Promise<TfLoadout | null>>();

/** One merc's loadout, fetched once a page; null when there is none to show. */
export function tfLoadoutOf(steamId: string): Promise<TfLoadout | null> {
	let hit = cache.get(steamId);
	if (!hit) {
		hit = fetch(
			new URL(
				`/api/renown/loadout/player/${encodeURIComponent(steamId)}`,
				env.NEXT_PUBLIC_SERVER_URL
			),
			{ credentials: "include" }
		)
			.then((response) => (response.ok ? response.json() : null))
			.then((answer: unknown) => {
				const loadout = parseTfLoadout(answer);
				return loadout && !loadout.private ? loadout : null;
			})
			.catch(() => null);
		cache.set(steamId, hit);
	}
	return hit;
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
