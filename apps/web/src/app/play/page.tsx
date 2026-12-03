import { PLAYLISTS } from "@renown/game-data";
import type { Metadata } from "next";

import { BreadcrumbJsonLd, ItemListJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { pageMeta, playlistNames } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description: `Pick a playlist and queue up for co-op Mann vs. Machine: ${playlistNames("or")}, each on its own schedule.`,
	path: "/play",
	title: "Play Mann vs. Machine",
});

export default function PlayPage() {
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Play", path: "/play" },
				]}
			/>
			{/* The playlists on the mission board, in the same order. */}
			<ItemListJsonLd
				items={PLAYLISTS.map((playlist) => ({
					name: playlist.label,
					path: `/play/${playlist.id}`,
				}))}
				name="Playlists"
			/>
			<RenownPortal initialOpen initialPlaylist="missions" />
		</>
	);
}
