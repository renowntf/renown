import {
	ACHIEVEMENTS,
	CHECK_IN_XP,
	EARLY_REWARDS,
	MVM_MISSIONS,
	PLAYLISTS,
	REFERRAL_XP,
} from "@renown/game-data";

import { enlistWords } from "@/lib/enlist-words";
import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";
import { loadSeasonName } from "@/lib/season-name-load";
import { loadPlayOpen } from "@/lib/share-data";

// Drawn when asked for: a picture made with the build would say "closed".
export const dynamic = "force-dynamic";

export const alt = "Join Renown";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image() {
	const [open, season] = await Promise.all([loadPlayOpen(), loadSeasonName()]);
	const words = enlistWords(open, season);
	return ogCard({
		kicker: words.kicker,
		lines: [words.card],
		stamp: words.stamp,
		// The drive ends when play opens.
		stats: open
			? [
					{ label: "Playlists", value: String(PLAYLISTS.length) },
					{ label: "Missions", value: String(MVM_MISSIONS.length) },
					{ label: "Achievements", value: String(ACHIEVEMENTS.length) },
				]
			: [
					{ label: "Daily punch-in", value: `+${CHECK_IN_XP} XP` },
					{ label: "Per friend", value: `+${REFERRAL_XP} XP` },
					{
						label: "Opening-day rewards",
						value: String(EARLY_REWARDS.length),
					},
				],
		title: "Mann Co. wants you",
	});
}
