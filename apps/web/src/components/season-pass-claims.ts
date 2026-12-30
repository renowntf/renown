// One round of season pass claims, a single one or "Claim all": each reward in
// turn. A reward the API refuses with a reason (409, such as a full pocket for
// Contract Rerolls) stays on the track and the round goes on past it. Any other
// failure ends the round, and the pass is asked for again: the season may be
// over, and the new one's rewards have other names.

import { isRecord } from "@/lib/api-read";
import { type SteamFeature, steamRequiredIn } from "@/lib/steam-required";

import { parseSeasonPassState, type SeasonPassState } from "./season-pass-view";

/** A reward the API refused, and why in its words. */
export interface KeptReward {
	reason: string;
	rewardId: string;
}

export interface SeasonPassClaim {
	/** How many rewards went through. */
	done: number;
	kept: KeptReward[];
	/** The feature when the account needs Steam to claim. */
	steam: SteamFeature | null;
}

/** Why this one reward was refused, or null for any other answer. */
async function refusedReason(response: Response): Promise<string | null> {
	if (response.status !== 409) {
		return null;
	}
	const body: unknown = await response.json();
	return isRecord(body) && typeof body.error === "string" && body.error
		? body.error
		: null;
}

export async function claimInTurn(
	rewardIds: readonly string[],
	send: (rewardId: string) => Promise<Response>,
	onState: (state: SeasonPassState) => void,
	readPass: () => Promise<SeasonPassState | null>
): Promise<SeasonPassClaim> {
	const round: SeasonPassClaim = { done: 0, kept: [], steam: null };
	try {
		for (const rewardId of rewardIds) {
			const response = await send(rewardId);
			round.steam = await steamRequiredIn(response);
			if (round.steam) {
				break;
			}
			const reason = await refusedReason(response);
			if (reason) {
				round.kept.push({ reason, rewardId });
				continue;
			}
			const next = response.ok
				? parseSeasonPassState(await response.json())
				: null;
			if (!next) {
				const now = await readPass();
				if (now) {
					onState(now);
				}
				break;
			}
			onState(next);
			if (next.claimed.includes(rewardId)) {
				round.done++;
			}
		}
	} catch {
		// The network went: what was claimed stays claimed.
	}
	return round;
}
