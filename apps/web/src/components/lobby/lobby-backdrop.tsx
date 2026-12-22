"use client";

// The picture behind the lobby: the background you have equipped
// (lobby-art.ts). "Mission Site" draws the mission's real map in 3D
// (MapBackdrop): until its first frame, TF2's main menu waits under it, not
// the map's photograph (a small picture blown up to the screen reads as a
// blur). A stock PvP map shows its MvM stand-in (lobbySceneOf); a map with no
// 3D version keeps its photograph. A phone never draws the 3D map, so there
// it shows the map's phone still instead (phone-stills.ts), sharp at a tall
// screen's full resolution.

import Image, { getImageProps } from "next/image";

import { COVER_PHOTO_SIZES } from "../map-photos";
import { mapHeroImage } from "../playlist-data";
import { artImage, type BackgroundArt, menuBackdrop } from "./lobby-art";
import { lobbySceneOf, MapBackdrop } from "./map-backdrop";
import {
	PHONE_LOBBY_MEDIA,
	phoneStill,
	WIDE_LOBBY_MEDIA,
} from "./phone-stills";

/** The picture under the lobby on a wide screen, and on a phone when it
 * differs (null: the same picture everywhere). */
export function lobbyBackdrop(
	art: BackgroundArt,
	mapId: string | undefined
): { phone: string | null; wide: string } {
	const scene = mapId ? lobbySceneOf(mapId) : null;
	const waitsFor3d = !mapId || scene !== null;
	if (art.image === null && !art.menu && waitsFor3d) {
		return { phone: phoneStill(scene), wide: menuBackdrop() };
	}
	return { phone: null, wide: artImage(art, mapHeroImage(mapId)) };
}

/** Where the picture is held in the frame. A sheet may move it: the
 * Smissmas tree hangs by its top on a wide screen (lobby.css). */
const heldAt = (focus: string) => `var(--lb-focus, ${focus})`;

/** One picture for both widths: a <picture> whose phone source the browser
 * picks by width, so a phone never downloads the wide one. It is the biggest
 * thing on the first screen, so each width's picture is asked for from the
 * page's head, ahead of the scripts: one preload per width, told apart by
 * media, and only the matching one is fetched. */
function ArtDirected({
	focus,
	phone,
	wide,
}: {
	focus: string;
	phone: string;
	wide: string;
}) {
	const common = { alt: "", fill: true, priority: true };
	const { props: phoneProps } = getImageProps({
		...common,
		sizes: "100vw",
		src: phone,
	});
	const { props: wideProps } = getImageProps({
		...common,
		sizes: COVER_PHOTO_SIZES,
		src: wide,
	});
	return (
		<>
			<link
				as="image"
				fetchPriority="high"
				href={phoneProps.src}
				imageSizes={phoneProps.sizes}
				imageSrcSet={phoneProps.srcSet}
				media={PHONE_LOBBY_MEDIA}
				rel="preload"
			/>
			<link
				as="image"
				fetchPriority="high"
				href={wideProps.src}
				imageSizes={wideProps.sizes}
				imageSrcSet={wideProps.srcSet}
				media={WIDE_LOBBY_MEDIA}
				rel="preload"
			/>
			<picture>
				<source
					media={PHONE_LOBBY_MEDIA}
					sizes={phoneProps.sizes}
					srcSet={phoneProps.srcSet}
				/>
				{/* biome-ignore lint/correctness/useImageSize: fill: the picture covers the backdrop */}
				<img
					{...wideProps}
					alt=""
					fetchPriority="high"
					style={{ ...wideProps.style, objectPosition: heldAt(focus) }}
				/>
			</picture>
		</>
	);
}

export function LobbyBackdrop({
	art,
	mapId,
	missionId,
}: {
	art: BackgroundArt;
	mapId: string | undefined;
	missionId: string | undefined;
}) {
	const { phone, wide } = lobbyBackdrop(art, mapId);
	return (
		<div
			aria-hidden="true"
			className="lb__backdrop"
			data-origin={art.origin}
			key={`${wide} ${phone}`}
		>
			{phone ? (
				<ArtDirected focus={art.focus} phone={phone} wide={wide} />
			) : (
				<Image
					alt=""
					fetchPriority="high"
					fill
					priority
					sizes={COVER_PHOTO_SIZES}
					src={wide}
					style={{ objectPosition: heldAt(art.focus) }}
				/>
			)}
			{/* "Mission Site" follows the mission: its real map, live in 3D. */}
			{art.image ? null : <MapBackdrop mapId={mapId} missionId={missionId} />}
		</div>
	);
}
