"use client";

// What stands under the card of a merc's profile: their stat tiles (#283)
// and the chip of their Renown ID card (#289). On your own profile the button
// that changes the stats, too.

import type { PlayerStatSheet, TimerPlayer } from "@renown/game-data";

import { MemberCardChip } from "../id-card/id-card-chip";
import type { StatLoad } from "../use-mvm-stats";
import { EditStats } from "./stat-picker";
import { StatTiles } from "./stat-tiles";
import { useProfileStats } from "./use-profile-stats";

import "../../styles/profile-hero.css";

export function ProfileHero({
	own,
	player,
	sheet,
}: {
	/** The visitor's own profile. */
	own: boolean;
	player: TimerPlayer;
	sheet: StatLoad<PlayerStatSheet>;
}) {
	const stats = useProfileStats(player.steamId);
	const source = {
		career: sheet.status === "ready" ? sheet.data.career : null,
		records: player,
	};
	const ready = stats.done && sheet.status !== "loading";
	return (
		<div className="ph" data-loading={ready ? undefined : ""}>
			{ready ? (
				<StatTiles
					label={`${player.displayName}'s stats`}
					picks={stats.picks}
					source={source}
				/>
			) : null}
			<div className="ph-row">
				<MemberCardChip name={player.displayName} steamId={player.steamId} />
				{own && ready ? <EditStats source={source} stats={stats} /> : null}
			</div>
		</div>
	);
}
