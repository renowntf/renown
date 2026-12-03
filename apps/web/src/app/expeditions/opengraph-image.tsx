import { playlistById } from "@renown/game-data";

import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";

// Words from the Expeditions playlist itself, like its playlist card, plus the
// first rule as a second line. The canonical page is /play/expeditions, so
// networks that follow og:url show that page's card instead.

export const alt = "Expeditions: endless Mann vs. Machine on Renown";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
	const entry = playlistById("expeditions");
	return ogCard({
		accent: "linear-gradient(180deg, #5885a2, #395c78)",
		art: "/assets/maps/mvm_coaltown.png",
		kicker: `Playlist · ${entry.tagline}`,
		lines: [entry.cadenceLabel, ...entry.rules.slice(0, 1)],
		stats: [
			{ label: "Length", value: entry.durationLabel },
			{
				label: "Mercs",
				value:
					entry.minPlayers === entry.maxPlayers
						? String(entry.maxPlayers)
						: `${entry.minPlayers}-${entry.maxPlayers}`,
			},
		],
		title: entry.label,
	});
}
