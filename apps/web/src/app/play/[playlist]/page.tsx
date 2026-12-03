import type { PlaylistId } from "@renown/game-data";
import { isPlaylistId, PLAYLIST_IDS, playlistById } from "@renown/game-data";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BreadcrumbJsonLd, WebPageJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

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
		siteCard: false,
		// Search results cut a description near 160 characters, so the
		// playlist's own words come first and the tagline stays on the page.
		description: `${entry.description} ${entry.durationLabel}, ${entry.minPlayers} to ${entry.maxPlayers} mercs. Co-op MvM for TF2 on Renown.`,
		path: `/play/${playlist}`,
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
	const entry = playlistById(playlist);
	const path = `/play/${playlist}`;
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Play", path: "/play" },
					{ name: entry.label, path },
				]}
			/>
			{/* Only words the playlist sheet shows: its tagline. How it differs
			    from stock MvM lives on the Season 0 update page. */}
			<WebPageJsonLd
				description={sentence(entry.tagline)}
				name={`${entry.label}, co-op MvM`}
				path={path}
			/>
			<RenownPortal initialOpen initialPlaylist={playlist} />
		</>
	);
}
