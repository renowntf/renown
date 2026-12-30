"use client";

// Your profile stats on Records > Achievements, over the showcase: the same
// tiles and the same picker as in your profile hero (#283).

import { Rule } from "../portal/shared";
import { parseTimerPlayer } from "../timer-parse";
import { usePlayerStatSheet } from "../use-mvm-stats";
import { useTimerAnswer } from "../use-timer";
import { StatPicker } from "./stat-picker";
import { StatTiles } from "./stat-tiles";
import { useProfileStats } from "./use-profile-stats";

import "../../styles/profile-hero.css";

export function MyProfileStats({ steamId }: { steamId: string | null }) {
	const { done, picks, save } = useProfileStats(steamId);
	const sheet = usePlayerStatSheet(steamId);
	const player = useTimerAnswer(
		steamId ? `/players/${encodeURIComponent(steamId)}` : null,
		parseTimerPlayer
	);
	const ready =
		done && sheet.status !== "loading" && player.status !== "loading";
	if (!(steamId && ready)) {
		return null;
	}
	const source = {
		career: sheet.status === "ready" ? sheet.data.career : null,
		records: player.status === "ready" ? player.data : null,
	};
	return (
		<section aria-label="Your profile stats" className="ph ph--mine">
			<Rule>Your profile stats</Rule>
			<StatTiles label="Your profile stats" picks={picks} source={source} />
			<div className="ph-row">
				<StatPicker onSave={save} picks={picks} source={source} />
			</div>
		</section>
	);
}
