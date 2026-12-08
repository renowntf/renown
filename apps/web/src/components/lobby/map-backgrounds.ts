// The lobby backgrounds of each map (owner, 1 Dec 2026): a pool of views per
// map, and every different mission a merc clears there unlocks the next one,
// in this order, until the pool runs out. The first view is the one a first
// clear gives, so it is the map's best known shot.
//
// Pictures are TF2 screenshots (origin "tf2"): they are earned only and
// never sold. Stock map views come from the TF2 Wiki; community map views
// from the TF2 Wiki or the map's own Workshop page, with the map's authors
// credited. Files: public/assets/maps/backgrounds/<slug>-<n>.webp.

import {
	findMapById,
	findWorkshopMap,
	workshopCredit,
} from "@renown/game-data";

import type { BackgroundArt } from "./lobby-art";

type From = "wiki" | "workshop";

interface MapPool {
	/** Where the views come from, unless a view says otherwise. */
	from: From;
	map: string;
	/** File and key slug: "decoy" gives lobby-decoy, lobby-decoy-2, ... */
	slug: string;
	/** The views in unlock order: a title, or a title and its own source. */
	views: readonly (string | readonly [string, From])[];
}

const POOLS: readonly MapPool[] = [
	{
		from: "wiki",
		map: "mvm_mannworks",
		slug: "mannworks",
		views: [
			"The Works",
			"The Hatch",
			"Right Lane",
			"The Yard",
			"Left Lane",
			"Bomb Deployed",
		],
	},
	{
		from: "wiki",
		map: "mvm_decoy",
		slug: "decoy",
		views: [
			"Cactus Valley",
			"The Hatch",
			"Left Lane",
			"Right Lane",
			"The Mann Sign",
			"The Saucer",
			"Bomb Deployed",
		],
	},
	{
		from: "wiki",
		map: "mvm_coaltown",
		slug: "coaltown",
		views: [
			"The Hatch",
			"Main Road",
			"Right Lane",
			"Mann Mining",
			"Left Lane",
			"Robot Spawn",
		],
	},
	{
		from: "wiki",
		map: "mvm_bigrock",
		slug: "bigrock",
		views: ["Mann Co. Headquarters", "Left Lane", "Center Bridge"],
	},
	{
		from: "wiki",
		map: "mvm_mannhattan",
		slug: "mannhattan",
		views: ["Sea Side Exports", "Shipping Yard", "Robot Spawn"],
	},
	{
		from: "wiki",
		map: "mvm_rottenburg",
		slug: "rottenburg",
		views: ["The Hatch", "Town Square", "Stone Tower"],
	},
	{
		from: "wiki",
		map: "mvm_ghost_town",
		slug: "ghost-town",
		views: ["Upgrade Station"],
	},
	{
		from: "wiki",
		map: "mvm_coastrock_rc3",
		slug: "coastrock",
		views: ["The Plaza", "The Courtyard", "Side Street", "The Bar"],
	},
	{
		from: "wiki",
		map: "mvm_waterfront_rc4",
		slug: "waterfront",
		views: ["The Waterfront", "The Hatch", "Robot Spawn"],
	},
	{
		from: "workshop",
		map: "mvm_meltdown_rc7",
		slug: "meltdown",
		views: [
			"The Plant",
			"Outer Yard",
			"The Hatch",
			"Loading Bay",
			"Upgrade Station",
			"Hall 4",
			"Warehouse",
		],
	},
	{
		from: "workshop",
		map: "mvm_area_52_rc4",
		slug: "area-52",
		views: [
			["Rooftops", "wiki"],
			"Front Gate",
			"The Compound",
			"The Outskirts",
			"Upgrade Station",
			"Watchtower",
			["The Hatch", "wiki"],
			["Gate A", "wiki"],
		],
	},
	{
		from: "workshop",
		map: "mvm_underworld_rc3",
		slug: "underworld",
		views: [
			"Mann Mining",
			"The Cavern",
			"Hotel Row",
			"Gold and Guns",
			"Skull Rock",
			"The Hatch",
			"Back Alley",
			"Rock Pass",
		],
	},
	{
		from: "workshop",
		map: "mvm_spacepost_rc1b",
		slug: "spacepost",
		views: ["Moon Base", "Pipelines", "Asteroid Field", "Sector 03"],
	},
];

/** "Clear a mission on Decoy", "Clear 3 missions on Decoy". */
export function mapStepLabel(step: number, name: string): string {
	return step === 1
		? `Clear a mission on ${name}`
		: `Clear ${step} missions on ${name}`;
}

/** The map's name, from its one label in game-data (maps.ts, workshop.ts). */
function mapName(mapId: string): string {
	const map = findMapById(mapId);
	if (!map) {
		throw new Error(`Map background pool for an unknown map: ${mapId}`);
	}
	return map.label;
}

/** Where a view's picture comes from, as the picker says it. */
function credit(pool: MapPool, from: From): string {
	if (from === "workshop") {
		const authors = findWorkshopMap(pool.map)?.authors ?? [];
		const by = workshopCredit(authors);
		return `From its Workshop page${by ? `, map ${by}` : ""}.`;
	}
	return "From the TF2 Wiki.";
}

/** Every map background, map by map, each pool in unlock order. */
export const MAP_BACKGROUND_ART: readonly BackgroundArt[] = POOLS.flatMap(
	(pool) => {
		const name = mapName(pool.map);
		return pool.views.map((view, index): BackgroundArt => {
			const [title, from] = typeof view === "string" ? [view, pool.from] : view;
			const step = index + 1;
			return {
				focus: "50% 40%",
				image: `/assets/maps/backgrounds/${pool.slug}-${step}.webp`,
				key: step === 1 ? `lobby-${pool.slug}` : `lobby-${pool.slug}-${step}`,
				line: `${step} of ${pool.views.length} on ${name}. ${credit(pool, from)}`,
				map: pool.map,
				name: `${name}: ${title}`,
				origin: "tf2",
				slot: "lobby",
				source: "map",
				sourceLabel: mapStepLabel(step, name),
				step,
			};
		});
	}
);
