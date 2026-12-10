// How the full-screen map photos are found and sized. The pages that show a
// map full screen (the lobby, the run debrief, the map profile) draw the photo
// under the live 3D map until its first frame (lobby/map-backdrop.tsx), so it
// must be sharp at full screen: a Workshop map's 512 px thumbnail is not, so
// each has a still made by tools/map-stills.ts (listed in map-stills.ts).
// playlist-data.ts picks between a stock map's scene, the still and the
// thumbnail (mapHeroImage, mapThumbnail).

import { MAP_STILLS } from "./map-stills";

/** A Workshop map's full-size still, when tools/map-stills.ts made one. */
export function mapStill(mapId: string | undefined): string | undefined {
	return mapId && Object.hasOwn(MAP_STILLS, mapId)
		? `/assets/maps/stills/${mapId}.webp`
		: undefined;
}

/**
 * The `sizes` of a 16:9 photo that covers the whole window. On a window
 * narrower than 16:9 (every phone held upright) the photo is as tall as the
 * window, so it is 16/9 of the window's height wide, far wider than the
 * window: "100vw" there made a phone load a picture a third of the width it
 * draws, blurred.
 */
export const COVER_PHOTO_SIZES = "(max-aspect-ratio: 16/9) 178vh, 100vw";
