import { ACHIEVEMENTS, MVM_MISSIONS, PLAYLISTS } from "@renown/game-data";

import {
	SEASON_UPDATE,
	SEASON_UPDATE_TITLE,
} from "@/components/season-0/season-update";
import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";
import { capitalized, PLAYLIST_COUNT_WORD } from "@/lib/site";

export const alt = `Renown ${SEASON_UPDATE_TITLE}`;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
	return ogCard({
		// The season update page's own header art.
		art: "/assets/og/season-0.jpg",
		kicker: SEASON_UPDATE.season,
		lines: [
			`${capitalized(PLAYLIST_COUNT_WORD)} playlists, contracts, medals and a season to climb.`,
		],
		stamp: "New season",
		stats: [
			{ label: "Playlists", value: String(PLAYLISTS.length) },
			{ label: "Missions", value: String(MVM_MISSIONS.length) },
			{ label: "Achievements", value: String(ACHIEVEMENTS.length) },
		],
		title: SEASON_UPDATE.name,
	});
}
