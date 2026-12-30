// The lobby and loading backgrounds that are never sold but can be equipped:
// the standard issue every merc has, and the views of each map, which its
// cleared missions unlock (map-unlocks.ts). The backgrounds sold for bars are
// catalog items (cosmetics/backgrounds.ts).
//
// The two defaults, the live 3D map of the mission behind the lobby and TF2's
// main menu of the season on the loading screen, are no key here: a slot with
// nothing in it shows them. Pure, so the site and the API agree on what each
// key takes.

/** The two background slots of the site. */
export type BackgroundSlot = "lobby" | "loading";

/** A map's views: how many there are, and the slug their keys start with. */
interface MapViewPool {
	map: string;
	slug: string;
	views: number;
}

/** Each map's pool. The site names the views (its map-backgrounds.ts). */
const MAP_VIEW_POOLS: readonly MapViewPool[] = [
	{ map: "mvm_mannworks", slug: "mannworks", views: 6 },
	{ map: "mvm_decoy", slug: "decoy", views: 7 },
	{ map: "mvm_coaltown", slug: "coaltown", views: 6 },
	{ map: "mvm_bigrock", slug: "bigrock", views: 3 },
	{ map: "mvm_mannhattan", slug: "mannhattan", views: 3 },
	{ map: "mvm_rottenburg", slug: "rottenburg", views: 3 },
	{ map: "mvm_ghost_town", slug: "ghost-town", views: 1 },
	{ map: "mvm_coastrock_rc3", slug: "coastrock", views: 4 },
	{ map: "mvm_waterfront_rc4", slug: "waterfront", views: 3 },
	{ map: "mvm_meltdown_rc7", slug: "meltdown", views: 7 },
	{ map: "mvm_area_52_rc4", slug: "area-52", views: 8 },
	{ map: "mvm_underworld_rc3", slug: "underworld", views: 8 },
	{ map: "mvm_spacepost_rc1b", slug: "spacepost", views: 4 },
];

/**
 * What a background that is never sold takes: nothing ("standard"), or
 * `step` different cleared missions on its map ("clears").
 */
export type UnsoldBackground =
	| { kind: "standard" }
	| { kind: "clears"; map: string; step: number };

const STANDARD: UnsoldBackground = { kind: "standard" };

const UNSOLD: Readonly<
	Record<BackgroundSlot, ReadonlyMap<string, UnsoldBackground>>
> = {
	loading: new Map<string, UnsoldBackground>([
		["loading-menu-mvm", STANDARD],
		["loading-site-photo", STANDARD],
	]),
	lobby: new Map<string, UnsoldBackground>([
		["lobby-menu-mvm", STANDARD],
		...MAP_VIEW_POOLS.flatMap(({ map, slug, views }) =>
			Array.from({ length: views }, (_, index): [string, UnsoldBackground] => {
				const step = index + 1;
				return [
					step === 1 ? `lobby-${slug}` : `lobby-${slug}-${step}`,
					{ kind: "clears", map, step },
				];
			})
		),
	]),
};

/** The keys of a slot's backgrounds that are never sold. */
export function unsoldBackgroundKeys(slot: BackgroundSlot): string[] {
	return [...UNSOLD[slot].keys()];
}

/**
 * What a key of a slot takes when it is never sold. Undefined for any other
 * slot or key: a background on sale, a default, a retired one.
 */
export function unsoldBackground(
	slot: unknown,
	key: unknown
): UnsoldBackground | undefined {
	if (!(slot === "lobby" || slot === "loading") || typeof key !== "string") {
		return undefined;
	}
	return UNSOLD[slot].get(key);
}
