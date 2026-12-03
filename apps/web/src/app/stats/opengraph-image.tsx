import {
	ACHIEVEMENTS,
	CASUAL_LEVEL_COUNT,
	CLASS_MASTERY,
} from "@renown/game-data";

import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";

export const alt = "Renown stats: leaderboards, latest runs and achievements";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
	return ogCard({
		kicker: "Stats",
		lines: ["Season and career boards, the latest runs and every achievement."],
		stats: [
			{ label: "Achievements", value: String(ACHIEVEMENTS.length) },
			{ label: "Career levels", value: String(CASUAL_LEVEL_COUNT) },
			{ label: "Classes to master", value: String(CLASS_MASTERY.length) },
		],
		title: "Service record",
	});
}
