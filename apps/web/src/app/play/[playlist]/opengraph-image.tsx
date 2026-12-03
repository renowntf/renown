import { isPlaylistId, PLAYLIST_IDS, playlistById } from "@renown/game-data";

import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";

export const alt = "A Renown playlist";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export function generateStaticParams() {
	return PLAYLIST_IDS.map((playlist) => ({ playlist }));
}

/** TF2's team and quality colours, one per playlist. */
const ACCENTS = {
	blue: "linear-gradient(180deg, #5885a2, #395c78)",
	gold: "linear-gradient(180deg, #e7b53b, #a87d1c)",
	green: "linear-gradient(180deg, #6a8f4a, #476b2e)",
	// Raid: TF2's Strange orange. Escort: its Unusual purple.
	orange: "linear-gradient(180deg, #cf6a32, #8f4520)",
	purple: "linear-gradient(180deg, #8650ac, #5b3478)",
	// Invasion: the Reverse-Engineered Ruby's cyan.
	cyan: "linear-gradient(180deg, #2db9c8, #1c7a85)",
	// Gauntlet: the Haunted quality's green.
	haunted: "linear-gradient(180deg, #38f3ab, #1b8a60)",
	red: "linear-gradient(180deg, #b8383b, #7e2527)",
} as const;

export default async function Image({
	params,
}: {
	params: Promise<{ playlist: string }>;
}) {
	const { playlist } = await params;
	if (!isPlaylistId(playlist)) {
		return ogCard({ kicker: "Play", title: "Renown" });
	}
	const entry = playlistById(playlist);
	return ogCard({
		accent: ACCENTS[entry.accent],
		// The tagline gets its own line: as part of the kicker, a long one
		// (Gauntlet's) wrapped into the title.
		kicker: "Playlist",
		lines: [entry.tagline, entry.cadenceLabel],
		stats: [
			{ label: "Length", value: entry.durationLabel },
			{
				label: "Mercs",
				value:
					entry.minPlayers === entry.maxPlayers
						? String(entry.maxPlayers)
						: `${entry.minPlayers}-${entry.maxPlayers}`,
			},
			...(entry.xpMultiplier !== 1
				? [{ label: "XP", value: `x${entry.xpMultiplier}` }]
				: []),
		],
		title: entry.label,
	});
}
