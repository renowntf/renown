"use client";

// What stands under the card of a merc's profile: their stat tiles (#283)
// and the chip of their Renown ID card (#289). On your own profile the button
// that changes the stats, too.

import type { PlayerStatSheet, TimerPlayer } from "@renown/game-data";

import { MemberCardChip } from "../id-card/id-card-chip";
import type { StatLoad } from "../use-mvm-stats";
import { StatPicker } from "./stat-picker";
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
	const { done, picks, save } = useProfileStats(player.steamId);
	const source = {
		career: sheet.status === "ready" ? sheet.data.career : null,
		records: player,
	};
	const ready = done && sheet.status !== "loading";
	return (
		<div className="ph" data-loading={ready ? undefined : ""}>
			{ready ? (
				<StatTiles
					label={`${player.displayName}'s stats`}
					picks={picks}
					source={source}
				/>
			) : null}
			<div className="ph-row">
				<MemberCardChip name={player.displayName} steamId={player.steamId} />
				{own && ready ? (
					<StatPicker onSave={save} picks={picks} source={source} />
				) : null}
			</div>
		</div>
	);
}
