import type { PlaylistId } from "@renown/game-data";
import { isPlaylistId, PLAYLIST_IDS, playlistById } from "@renown/game-data";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import RenownPortal from "@/components/renown-portal";

export const dynamicParams = false;

export function generateStaticParams(): { playlist: PlaylistId }[] {
	return PLAYLIST_IDS.map((playlist) => ({ playlist }));
}

export async function generateMetadata({
	params,
}: {
	params: Promise<{ playlist: string }>;
}): Promise<Metadata> {
	const { playlist } = await params;
	return {
		title: isPlaylistId(playlist)
			? `Play ${playlistById(playlist).label}`
			: "Play",
	};
}

export default async function PlaylistPage({
	params,
}: {
	params: Promise<{ playlist: string }>;
}) {
	const { playlist } = await params;
	if (!isPlaylistId(playlist)) {
		notFound();
	}
	return <RenownPortal initialOpen initialPlaylist={playlist} />;
}
