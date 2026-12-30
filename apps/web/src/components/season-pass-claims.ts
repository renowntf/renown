// One round of season pass claims, a single one or "Claim all": each reward in
// turn. A reward the API refuses with a reason (409, such as a full pocket for
// Contract Rerolls) stays on the track and the round goes on past it. Any other
// failure ends the round, and the pass is asked for again: the season may be
// over, and the new one's rewards have other names. So does a claim without an
// answer: it may have gone through, so it counts when the pass says so, and it
// is never sent again by itself (#946).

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
	for (const rewardId of rewardIds) {
		let next: SeasonPassState | null = null;
		try {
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
			next = response.ok ? parseSeasonPassState(await response.json()) : null;
		} catch {
			// No answer: the reward may be claimed all the same.
		}
		const now = next ?? (await readPass().catch(() => null));
		if (now) {
			onState(now);
			if (now.claimed.includes(rewardId)) {
				round.done++;
			}
		}
		if (!next) {
			break;
		}
	}
	return round;
}
