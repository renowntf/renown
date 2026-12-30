import { CUSTOM_TITLE_ID, cleanCustomTitle } from "@renown/game-data";
import type { Db } from "mongodb";

import { COSMETIC_WALLETS, type StoredWallet } from "./bar-store";
import { BARS_NOT_READY, barsReady } from "./bars-ready";
import { readChatMute } from "./chat/chat-moderation-store";
import type { CosmeticRefusal } from "./cosmetics-earned";
import { customTitleSaveProblem } from "./custom-title";

/**
 * Keeps the merc's own words for their custom title (#282) and puts it on.
 * Null when done. The words stay with the merc: one who trades the item away
 * no longer shows them, and the next owner writes their own. A merc who is
 * muted in chat cannot write any, and a mute takes the kept ones away
 * (chat/chat-moderation-store.ts setChatMute).
 */
export async function saveCustomTitle(
	db: Db,
	steamId: string,
	raw: string,
	now: Date
): Promise<CosmeticRefusal | null> {
	if (!barsReady()) {
		return { error: BARS_NOT_READY, status: 503 };
	}
	const titleText = cleanCustomTitle(raw);
	const problem = customTitleSaveProblem(titleText);
	if (problem) {
		return { error: problem, status: 400 };
	}
	if (await readChatMute(db, steamId, now)) {
		return {
			error: "You are muted in chat, so you cannot write a title now",
			status: 403,
		};
	}
	// Only while the item is owned, in the same write.
	const saved = await db.collection<StoredWallet>(COSMETIC_WALLETS).updateOne(
		{ _id: steamId, owned: CUSTOM_TITLE_ID },
		{
			$set: {
				"equipped.title": CUSTOM_TITLE_ID,
				titleText,
				updatedAt: now,
			},
		}
	);
	return saved.matchedCount > 0
		? null
		: { error: "Not in your backpack", status: 403 };
}
