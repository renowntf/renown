import type { PlaylistId } from "@renown/game-data";
import {
	isPlaylistId,
	PLAY_PATH,
	PLAYLIST_IDS,
	playlistById,
	playlistPage,
} from "@renown/game-data";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { GoalsSeedProvider } from "@/components/community/goals-seed";
import { BreadcrumbJsonLd, WebPageJsonLd } from "@/components/json-ld";
import { lobbyPhoto } from "@/components/map-photos";
import { PlaySeedProvider } from "@/components/play-seed";
import { opensMissionPicker } from "@/components/portal/portal-routes";
import RenownPortal from "@/components/renown-portal";
import { readGoalsSeed } from "@/lib/goals-seed-server";
import { readPlaySeed } from "@/lib/play-seed-server";
import { fitDescription, pageMeta } from "@/lib/site";

/** A line ends with a full stop unless it already ends a sentence. */
function sentence(line: string): string {
	return /[.!?]$/.test(line) ? line : `${line}.`;
}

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
	if (!isPlaylistId(playlist)) {
		return { title: "Play" };
	}
	const entry = playlistById(playlist);
	return pageMeta({
		// Search results cut a description near 155 characters, so the
		// playlist's own words come first and the tagline stays on the page.
		description: fitDescription(entry.description, [
			`${entry.durationLabel}, ${entry.minPlayers} to ${entry.maxPlayers} mercs.`,
			"Co-op MvM for TF2 on Renown.",
		]),
		path: playlistPage(playlist),
		siteCard: false,
		title: `${entry.label}, co-op MvM`,
	});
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
	// Drawn on each request, so the lobby itself is in the first HTML
	// (app/page.tsx).
	await connection();
	const now = Date.now();
	// The boss card and the order sheet in the first HTML
	// (community/goals-seed.tsx, play-seed.tsx).
	const [goals, seed] = await Promise.all([readGoalsSeed(), readPlaySeed()]);
	const entry = playlistById(playlist);
	const path = playlistPage(playlist);
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Play", path: PLAY_PATH },
					{ name: entry.label, path },
				]}
			/>
			{/* Only words the playlist sheet shows: its tagline. How it differs
			    from stock MvM lives on the season update page. */}
			<WebPageJsonLd
				description={sentence(entry.tagline)}
				name={`${entry.label}, co-op MvM`}
				path={path}
			/>
			{/* The lobby with this playlist chosen; a playlist of missions opens
			    the mission picker over it, a drop-in one shows its servers. */}
			<GoalsSeedProvider goals={goals}>
				<PlaySeedProvider seed={seed}>
					<RenownPortal
						heading={`${entry.label}, co-op MvM`}
						initialPicker={opensMissionPicker(playlist)}
						initialPlaylist={playlist}
						lobbyPhoto={lobbyPhoto(playlist, new Date(now))}
						serverNow={now}
					/>
				</PlaySeedProvider>
			</GoalsSeedProvider>
		</>
	);
}
