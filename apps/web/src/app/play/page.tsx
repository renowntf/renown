import {
	DEFAULT_PLAYLIST_ID,
	PLAY_PATH,
	PLAYLISTS,
	playlistPage,
} from "@renown/game-data";
import type { Metadata } from "next";

import { BreadcrumbJsonLd, ItemListJsonLd } from "@/components/json-ld";
import { opensMissionPicker } from "@/components/portal/portal-routes";
import RenownPortal from "@/components/renown-portal";
import { pageMeta, playlistNames } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description: `Pick a playlist and queue up for co-op Mann vs. Machine: ${playlistNames("or")}, each on its own schedule.`,
	path: PLAY_PATH,
	title: "Play Mann vs. Machine",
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
			{/* Play is the lobby: the default playlist chosen, its mission picker
			    open over it. */}
			<RenownPortal
				initialPicker={opensMissionPicker(DEFAULT_PLAYLIST_ID)}
				initialPlaylist={DEFAULT_PLAYLIST_ID}
			/>
		</>
	);
}
