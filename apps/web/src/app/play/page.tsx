import {
	DEFAULT_PLAYLIST_ID,
	PLAY_PATH,
	PLAYLISTS,
	playlistPage,
} from "@renown/game-data";
import type { Metadata } from "next";
import { connection } from "next/server";

import { GoalsSeedProvider } from "@/components/community/goals-seed";
import { BreadcrumbJsonLd, ItemListJsonLd } from "@/components/json-ld";
import { lobbyPhoto } from "@/components/map-photos";
import { PlaySeedProvider } from "@/components/play-seed";
import RenownPortal from "@/components/renown-portal";
import { readGoalsSeed } from "@/lib/goals-seed-server";
import { readPlaySeed } from "@/lib/play-seed-server";
import { PLAYLIST_COUNT_WORD, pageMeta } from "@/lib/site";

const TITLE = "Play Mann vs. Machine";

export const metadata: Metadata = pageMeta({
	description: `Pick one of ${PLAYLIST_COUNT_WORD} playlists and queue for co-op Mann vs. Machine, each on its own schedule.`,
	path: PLAY_PATH,
	title: TITLE,
});

// Drawn on each request, so the lobby itself is in the first HTML
// (app/page.tsx).
export default async function PlayPage() {
	await connection();
	const now = Date.now();
	// The boss card and the order sheet in the first HTML
	// (community/goals-seed.tsx, play-seed.tsx).
	const [goals, seed] = await Promise.all([readGoalsSeed(), readPlaySeed()]);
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
			<GoalsSeedProvider goals={goals}>
				<PlaySeedProvider seed={seed}>
					<RenownPortal
						heading={TITLE}
						initialPlaylist={DEFAULT_PLAYLIST_ID}
						lobbyPhoto={lobbyPhoto(DEFAULT_PLAYLIST_ID, new Date(now))}
						serverNow={now}
					/>
				</PlaySeedProvider>
			</GoalsSeedProvider>
		</>
	);
}
