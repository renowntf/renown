import { effectiveTunables, type RenownAdminConfig } from "@renown/game-data";
import { Effect } from "effect";

import { orDefault } from "./lib/or-default";
import { playIsOpen } from "./play-gate";
import { findLatestServerProgress } from "./progress-reads";
import { settleRecruitDrive } from "./recruit-drive";
import { Database } from "./services/database";
import { seasonInForce } from "./tunables-store";

/**
 * The season whose XP counts now, or null when Admin turned the season reset
 * of XP off and every season's does.
 */
export function xpSeason(
	config: Pick<RenownAdminConfig, "season" | "tunables">,
	now: Date
): number | null {
	return effectiveTunables(config).seasons.resetXp
		? seasonInForce(config, now).number
		: null;
}

/**
 * The signed-in merc's own progress, with one level from all their XP
 * (progress-reads.ts). Their recruitment drive is settled first, so it counts
 * from the first visit after opening day, with or without a game.
 */
export const readOwnProgress = Effect.fn("readOwnProgress")(function* (
	steamId: string,
	config: RenownAdminConfig,
	nowMs: number
) {
	const database = yield* Database;
	if (playIsOpen()) {
		yield* database
			.run((db) =>
				settleRecruitDrive(db, steamId, nowMs, effectiveTunables(config))
			)
			.pipe(orDefault(() => null));
	}
	return yield* findLatestServerProgress(
		steamId,
		xpSeason(config, new Date(nowMs))
	);
});
