// The Smissmas maps of TF2's December 2026 update (issue #2): normal maps,
// played as Mann vs. Machine through AOT like any other in the AOT map pool
// (aot-map-pool.ts). Their place in the rotation is seasonal. A map must first
// pass its test run there; then Expeditions and the Gauntlet pick from it only
// while Smissmas is on (Admin's Smissmas dates, 1 December to 7 January by
// default), and it leaves by itself after the last day. Its page, stamp and
// contracts stay, so what a merc earned on it stays too.
//
// smissmas-maps.test.ts holds a passing map to its files: its nav mesh must be
// in tools/tf-assets/manifest.txt, the list the game servers install from.

import { smissmasOn } from "./tunables-seasons";
import { effectiveTunables } from "./tunables-values";

/** The Smissmas maps by file name. TF2's own update installs the maps. */
export const SMISSMAS_MAP_IDS: readonly string[] = [
	"cp_outpost",
	"koth_databank_snowy",
	"koth_fjord",
	"pl_permafrost",
	"pl_sawtooth",
];

/** When the maps joined the rotation: the first daily turn after their test
 * runs. A day or a week that began before it keeps the maps it was shown
 * with. */
const JOINED_AT = Date.parse("2026-12-28T09:00:00.000Z");

export function isSmissmasMap(mapId: string): boolean {
	return SMISSMAS_MAP_IDS.includes(mapId);
}

/**
 * Whether the season lets a map in a playlist window: always for a map that
 * is not seasonal, and for a Smissmas map only when Smissmas is on at every
 * one of `times`, none of them before the maps joined. A window longer than a
 * day gives its first and last moment, so it never carries a map past the last
 * day.
 */
export function isMapInSeason(
	mapId: string,
	times: readonly Date[],
	config: Parameters<typeof effectiveTunables>[0]
): boolean {
	if (!isSmissmasMap(mapId)) {
		return true;
	}
	const values = effectiveTunables(config);
	return times.every(
		(time) => time.getTime() >= JOINED_AT && smissmasOn(values, time)
	);
}
