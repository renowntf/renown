import {
	type EliteXpAward,
	type TimerSubmitAnswer,
	timedRunFinishers,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { type StoredXpGrant, XP_GRANTS } from "./birthday-records";
import { upsertOnce } from "./lib/mongo-once";
import type { StoredTimedRun } from "./timer-store";

// The Elite XP of a timed run (game-data elite-xp.ts): one XP grant for each
// merc in from the start, paid whole at their next sync with no boost on top.

/** The run's Elite XP while the run counts, or null. */
export function eliteXpOf(
	run: Pick<StoredTimedRun, "eliteXp" | "invalid">
): EliteXpAward | null {
	return run.invalid ? null : (run.eliteXp ?? null);
}

/** What the game server is told of it, for its chat and its log. */
export function eliteXpAnswer(
	run: StoredTimedRun
): Pick<TimerSubmitAnswer, "eliteXp"> {
	const award = eliteXpOf(run);
	return award
		? {
				eliteXp: {
					...award,
					steamIds: timedRunFinishers(run).map((merc) => merc.steamId),
				},
			}
		: {};
}

/**
 * Owes each merc the run's Elite XP. The grant's id is the run and the merc,
 * so a run that is sent twice pays once.
 */
export async function oweEliteXp(
	db: Db,
	run: StoredTimedRun,
	now: Date
): Promise<void> {
	const award = eliteXpOf(run);
	if (!award) {
		return;
	}
	await Promise.all(
		timedRunFinishers(run).map((merc) =>
			upsertOnce(() =>
				db.collection<StoredXpGrant>(XP_GRANTS).updateOne(
					{ _id: `elite-xp:${run._id}:${merc.steamId}` },
					{
						$setOnInsert: {
							createdAt: now,
							label: "Elite XP",
							paidAt: null,
							paidBy: null,
							source: "elite-xp",
							steamId: merc.steamId,
							xp: award.xp,
						},
					},
					{ upsert: true }
				)
			)
		)
	);
}
