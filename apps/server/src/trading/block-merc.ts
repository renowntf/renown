import type { Db } from "mongodb";

import { leaveLive } from "./live-trade";
import { closeOpen } from "./offers";
import { saveBlock } from "./trade-choices";
import { refusal, type TradeRefusal, tradesOf } from "./trade-model";

/**
 * Blocks a merc, or lets them in again. Blocking also ends what these two
 * have open: offers either way, and an invite or a live trade that is not
 * being made yet. Nobody is told.
 */
export async function blockMerc(
	db: Db,
	steamId: string,
	other: string,
	blocked: boolean,
	now: Date
): Promise<TradeRefusal | null> {
	if (other === steamId) {
		return refusal("You cannot block yourself.", 400);
	}
	if (!(await saveBlock(db, steamId, other, blocked, now))) {
		return refusal("Your block list is full. Unblock somebody first.");
	}
	if (!blocked) {
		return null;
	}
	const running = await tradesOf(db)
		.find({ members: steamId, status: { $in: ["open", "waiting"] } })
		.toArray();
	for (const trade of running) {
		if (!trade.members.includes(other)) {
			continue;
		}
		if (trade.kind === "live") {
			await leaveLive(db, steamId, trade._id, now);
		} else {
			await closeOpen(
				db,
				trade,
				trade.a === steamId ? "cancelled" : "declined",
				now
			);
		}
	}
	return null;
}
