// The lobby's picture on a phone. A phone never draws the live 3D map
// (map-backdrop.tsx keepsPhoto), and TF2's main menu painting is a
// landscape picture: cropped to a tall screen it is blown up about three
// times and reads as a blur. So each 3D map has a still drawn from its own
// scene at a phone's size (1290x2796, the tallest common phone at full
// resolution), in public/assets/maps/stills/phone/<map>.webp.
//
//   bun tools/map-stills-render.ts --phone <map> [...]
//
// draws them from the spot below (lobby-spots.ts, from 0): the one whose
// middle shows the map best on a narrow screen, not a wall or a crate.

/** The width at which the lobby lays out for a phone (phone.css), the same
 * one at which map-backdrop.tsx keeps the 3D map off. */
export const PHONE_LOBBY_MEDIA = "(max-width: 760px)";
/** Every width above it: the wide lobby. */
export const WIDE_LOBBY_MEDIA = "(min-width: 760.01px)";

export const PHONE_STILL_WIDTH = 1290;
export const PHONE_STILL_HEIGHT = 2796;

/** The spot each 3D map's phone still is drawn from. */
export const PHONE_STILL_SPOTS: Readonly<Record<string, number>> = {
	mvm_area_52_rc4: 1,
	mvm_badwater_final: 0,
	mvm_bigrock: 1,
	mvm_coaltown: 0,
	mvm_coastrock_rc3: 0,
	mvm_decoy: 0,
	mvm_downtown_final4b: 0,
	mvm_ghost_town: 0,
	mvm_giza_b7: 0,
	mvm_intersection: 0,
	mvm_isolation_rc3: 0,
	mvm_mannhattan: 1,
	mvm_mannworks: 0,
	mvm_meltdown_rc7: 1,
	mvm_metro_rc4: 0,
	mvm_newnormandy: 1,
	mvm_rottenburg: 0,
	mvm_sequoia_rc8: 1,
	mvm_spacepost_rc1b: 0,
	mvm_underground_rc4: 0,
	mvm_underworld_rc3: 0,
	mvm_waterfront_rc4: 1,
	mvm_yucatan_rc4: 0,
};

/** The phone still of a 3D lobby map (a MAP_SCENES id), or null. */
export function phoneStill(scene: string | null): string | null {
	return scene !== null && Object.hasOwn(PHONE_STILL_SPOTS, scene)
		? `/assets/maps/stills/phone/${scene}.webp`
		: null;
}
