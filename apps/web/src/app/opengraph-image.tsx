import { PLAYLISTS } from "@renown/game-data";

import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";
import { capitalized, PLAYLIST_COUNT_WORD } from "@/lib/site";

// The card for every page without its own, such as the home page.

export const alt = "Renown: co-op Mann vs. Machine for Team Fortress 2";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
	return ogCard({
		hero: "/assets/tf2/character-mvm-heavy.png",
		kicker: "Co-op Mann vs. Machine for TF2",
		lines: [
			"Seasons, contracts, medals and leaderboards.",
			`${capitalized(PLAYLIST_COUNT_WORD)} playlists on one schedule.`,
		],
		// The first four playlists, the ones that fit the card's plates.
		stats: PLAYLISTS.slice(0, 4).map((playlist) => ({
			label: playlist.label,
			value: playlist.durationLabel,
		})),
		title: "Renown",
	});
}
