import {
	CHECK_IN_XP,
	DEFAULT_SEASON_PARTS,
	EARLY_REWARDS,
	REFERRAL_XP,
} from "@renown/game-data";

import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";

export const alt = `Enlist for Renown ${DEFAULT_SEASON_PARTS.season}`;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
	return ogCard({
		kicker: "Mann Co. recruitment drive",
		lines: ["Hold your place, bank XP and call up your squad."],
		stamp: "Now enlisting",
		stats: [
			{ label: "Daily punch-in", value: `+${CHECK_IN_XP} XP` },
			{ label: "Per friend", value: `+${REFERRAL_XP} XP` },
			{ label: "Opening-day rewards", value: String(EARLY_REWARDS.length) },
		],
		title: "Mann Co. wants you",
	});
}
