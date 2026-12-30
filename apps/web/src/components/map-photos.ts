// How the full-screen map photos are found and sized. The pages that show a
// map full screen (the lobby, the run debrief, the map profile) draw the photo
// under the live 3D map until its first frame (lobby/map-backdrop.tsx), so it
// must be sharp at full screen: a Workshop map's 512 px thumbnail is not, so
// each has a still made by tools/map-stills.ts (listed in map-stills.ts).
// mapHeroImage and mapThumbnail pick between a stock map's scene, the still,
// the thumbnail and an Attack on Teufort map's photo (pool-photos.ts). Nothing here needs the browser, so a server page can ask
// it too (lobbyPhoto).

import {
	findWorkshopMap,
	getPlaylistState,
	type PlaylistId,
} from "@renown/game-data";

import { MAP_STILLS } from "./map-stills";
import { POOL_PHOTOS } from "./pool-photos";

/** A Workshop map's full-size still, when tools/map-stills.ts made one. */
export function mapStill(mapId: string | undefined): string | undefined {
	return mapId && Object.hasOwn(MAP_STILLS, mapId)
		? `/assets/maps/stills/${mapId}.webp`
		: undefined;
}

/** An Attack on Teufort map's photo, when tools/pool-photos.ts made one. */
function poolPhoto(mapId: string | undefined): string | undefined {
	return mapId && POOL_PHOTOS.has(mapId)
		? `/assets/maps/pool/${mapId}.webp`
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

// Every map shows a scene from inside the map. Foundry's and Viaduct's .png
// are overhead plans (the Foundry Route banner uses one), so these two use a
// scene of their own.
export const MAP_HERO_IMAGE_URLS: Readonly<Record<string, string>> = {
	cp_badlands: "/assets/maps/cp_badlands.png",
	cp_foundry: "/assets/maps/cp_foundry-scene.jpg",
	cp_outpost: "/assets/maps/cp_outpost.png",
	ctf_2fort: "/assets/maps/ctf_2fort.png",
	koth_databank_snowy: "/assets/maps/koth_databank_snowy.png",
	koth_fjord: "/assets/maps/koth_fjord.png",
	koth_viaduct: "/assets/maps/koth_viaduct-scene.jpg",
	mvm_bigrock: "/assets/maps/mvm_bigrock.png",
	mvm_coaltown: "/assets/maps/mvm_coaltown.png",
	mvm_decoy: "/assets/maps/mvm_decoy.png",
	mvm_ghost_town: "/assets/maps/mvm_ghost_town.png",
	mvm_mannhattan: "/assets/maps/mvm_mannhattan.png",
	mvm_mannworks: "/assets/maps/mvm_mannworks.png",
	mvm_rottenburg: "/assets/maps/mvm_rottenburg.png",
	pl_permafrost: "/assets/maps/pl_permafrost.png",
	pl_upward: "/assets/maps/pl_upward.png",
};

const FALLBACK_MAP_PHOTO = "/assets/maps/mvm_mannworks.png";

/** The map's photo, sharp at full screen: a Workshop map shows its still
 * (map-photos.ts), and its author's thumbnail only when it has none. */
export function mapHeroImage(mapId: string | undefined): string {
	return (
		(mapId ? MAP_HERO_IMAGE_URLS[mapId] : undefined) ??
		mapStill(mapId) ??
		(mapId ? findWorkshopMap(mapId)?.image : undefined) ??
		poolPhoto(mapId) ??
		FALLBACK_MAP_PHOTO
	);
}

/** A small picture of the map, for a plain <img> a few dozen pixels wide (a
 * showcase row, a notification's icon): the Workshop item's 512 px picture
 * before the full-size still, so a 60 px icon does not load a 2560 px file. */
export function mapThumbnail(mapId: string | undefined): string {
	return (
		(mapId ? MAP_HERO_IMAGE_URLS[mapId] : undefined) ??
		(mapId ? findWorkshopMap(mapId)?.image : undefined) ??
		mapStill(mapId) ??
		poolPhoto(mapId) ??
		FALLBACK_MAP_PHOTO
	);
}

/** The photograph a guest's lobby opens on: the map of the first mission in
 * the playlist's window at that time, as the order sheet picks it
 * (play-state.ts chosenEntry) under the standard lobby and loading art. The
 * server draws it under the loading screen, so the picture the lobby then
 * shows is in the page before any script runs. */
export function lobbyPhoto(playlistId: PlaylistId, at: Date): string {
	return mapHeroImage(
		getPlaylistState(playlistId, at).current.entries[0]?.mapId
	);
}
