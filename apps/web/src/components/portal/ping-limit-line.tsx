"use client";

// One small line in the lobby's order sheet: signal bars for the player's
// best region and their ping limit ("Ping limit 176", or "Ping limit off";
// just "Ping limit" while the settings are not known).
// A click opens the Matchmaking settings dialog, where the regions are.

import { pingLimitLabel } from "@renown/game-data";

import {
	openMatchmakingSettings,
	useMatchmakingSettings,
} from "../use-matchmaking-settings";
import { bestRegionReading, useRegionPings } from "../use-region-ping";
import { PingBars } from "./region-ping";

import "../../styles/matchmaking-settings.css";

export function PingLimitLine({ enabled }: { enabled: boolean }) {
	const { settings } = useMatchmakingSettings(enabled);
	const best = bestRegionReading(useRegionPings(enabled));
	if (!enabled) {
		return null;
	}
	const limit = settings ? pingLimitLabel(settings.pingLimit) : "Ping limit";
	const where = best
		? `Best region ${best.region.label}, ${best.reading.ms} ms`
		: "Measuring your ping";
	return (
		<button
			aria-label={`${limit}. ${where}. Matchmaking settings`}
			className="mm-line"
			data-testid="ping-limit-line"
			onClick={openMatchmakingSettings}
			title={`${where}. Matchmaking settings`}
			type="button"
		>
			<PingBars ms={best?.reading.ms ?? null} />
			<span>{limit}</span>
		</button>
	);
}
