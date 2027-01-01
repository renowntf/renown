import type { RenownAdminConfig } from "@renown/game-data";
import type { Db } from "mongodb";

import {
	payClaim,
	SEASON_PASS_CLAIMS,
	type StoredSeasonPassClaim,
} from "./season-pass-store";
import { seasonInForce } from "./tunables-store";

/** Most owed claims paid in one visit. */
const OWED_LIMIT = 50;

/**
 * Pays the claims of past seasons whose payout failed on the way. The merc
 * claimed them in time, but they are no longer on the track to claim again.
 * They are paid from the claim as it was kept, with the key claiming uses, so
 * nothing pays twice. A Contract Reroll that does not fit in the pocket stays
 * owed. A claim of the season in force is left to the merc, who sees it open.
 */
export async function payOwedSeasonClaims(
	db: Db,
	steamId: string,
	config: Pick<RenownAdminConfig, "season" | "tunables">,
	now: Date
): Promise<void> {
	const owed = await db
		.collection<StoredSeasonPassClaim>(SEASON_PASS_CLAIMS)
		.find({
			paidAt: null,
			seasonId: { $ne: seasonInForce(config, now).id },
			steamId,
		})
		.limit(OWED_LIMIT)
		.toArray();
	for (const claim of owed) {
		// biome-ignore lint/performance/noAwaitInLoops: one wallet, one payout at a time.
		await payClaim(
			db,
			steamId,
			`Season ${claim.seasonNumber}`,
			{
				amount: claim.amount || undefined,
				cosmeticId: claim.cosmeticId,
				id: claim.rewardId,
				kind: claim.kind,
				label: claim.label,
				level: claim.level,
				quality: claim.quality,
				season: claim.season,
			},
			now,
			config
		);
	}
}
