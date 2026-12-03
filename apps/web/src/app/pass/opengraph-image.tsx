import {
	BATTLE_PASS_LEVELS,
	BATTLE_PASS_MILESTONE_EVERY,
	BATTLE_PASS_THEME_IDS,
} from "@renown/game-data";

import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";

export const alt = "The Renown season pass";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
	return ogCard({
		// The season's header art; cp_foundry.png is a tall overhead map.
		art: "/assets/og/season-0.jpg",
		kicker: "Season pass",
		lines: [
			`A reward on every level and a headline reward at level ${BATTLE_PASS_LEVELS}.`,
			"Every free reward is earned by playing.",
		],
		stats: [
			{ label: "Levels", value: String(BATTLE_PASS_LEVELS) },
			{
				label: "Milestones",
				value: String(
					Math.floor(BATTLE_PASS_LEVELS / BATTLE_PASS_MILESTONE_EVERY)
				),
			},
			{ label: "Themes", value: String(BATTLE_PASS_THEME_IDS.length) },
		],
		title: "Climb the pass",
	});
}
