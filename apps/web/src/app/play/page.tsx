import {
	DEFAULT_PLAYLIST_ID,
	PLAY_PATH,
	PLAYLISTS,
	playlistPage,
} from "@renown/game-data";
import type { Metadata } from "next";

import { BreadcrumbJsonLd, ItemListJsonLd } from "@/components/json-ld";
import { lobbyPhoto } from "@/components/map-photos";
import RenownPortal from "@/components/renown-portal";
import { pageMeta, playlistNames } from "@/lib/site";

const TITLE = "Play Mann vs. Machine";

// The lobby's photograph follows the week's missions (app/page.tsx).
export const revalidate = 3600;

export const metadata: Metadata = pageMeta({
	description: `Pick a playlist and queue for co-op MvM: ${playlistNames("or")}, each on its own schedule.`,
	path: PLAY_PATH,
	title: TITLE,
});

export default function PlayPage() {
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Play", path: PLAY_PATH },
				]}
			/>
			{/* The playlists in the lobby, in the same order. */}
			<ItemListJsonLd
				items={PLAYLISTS.map((playlist) => ({
					name: playlist.label,
					path: playlistPage(playlist.id),
				}))}
				name="Playlists"
			/>
			{/* Play is the lobby with the default playlist chosen. The mission
			    picker stays closed until the merc opens it (Pick missions);
			    a playlist's own Play address still opens it on arrival. */}
			<RenownPortal
				heading={TITLE}
				initialPlaylist={DEFAULT_PLAYLIST_ID}
				lobbyPhoto={lobbyPhoto(DEFAULT_PLAYLIST_ID, new Date())}
			/>
		</>
	);
}
