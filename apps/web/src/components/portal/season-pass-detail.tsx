// The season pass sheet's detail: the picked cell's rewards in full, with a
// claim button once earned, else what it takes to earn them.

import type { BattlePassDefinition, BattlePassReward } from "@renown/game-data";

import type { SteamFeature } from "@/lib/steam-required";

import { LinkSteamPanel } from "../link-steam-panel";
import { BATTLE_PASS_KIND_NAMES, type RewardState } from "../season-pass-view";
import SteamSignInButton from "../steam-sign-in-button";
import { PassRewardArt } from "./pass-reward-art";
import { RewardName } from "./season-pass-item";
import { detailStateLine, ruleLine } from "./season-pass-words";

import "../../styles/season-pass.css";

export function PassDetail({
	authenticated,
	busy,
	closed,
	level,
	onClaim,
	pass,
	rewards,
	seasonOver,
	state,
	steam,
}: {
	authenticated: boolean;
	busy: boolean;
	/** Why nothing can be claimed right now, or null. */
	closed: string | null;
	/** The picked cell's level. */
	level: number;
	onClaim: () => void;
	pass: BattlePassDefinition;
	rewards: readonly BattlePassReward[];
	seasonOver: boolean;
	state: RewardState;
	/**
	 * Set when the account has no Steam: the link-Steam panel stands in place
	 * of the claim control, the sheet's one ask.
	 */
	steam: SteamFeature | null;
}) {
	return (
		<section aria-live="polite" className="bp-detail">
			{rewards.length === 0 ? (
				<p className="bp-detail__empty">
					Nothing in this column at level {level}.
				</p>
			) : (
				<>
					<ul>
						{rewards.map((reward) => (
							<li key={reward.id}>
								<PassRewardArt
									background={pass.art.background}
									reward={reward}
									size={64}
								/>
								<span>
									<RewardName reward={reward} seasonOver={seasonOver} />
									<small>
										{BATTLE_PASS_KIND_NAMES[reward.kind]} · Level {reward.level}{" "}
										· {reward.track === "free" ? "Free" : "Renown Plus"}
									</small>
									<span>{reward.detail}</span>
									{reward.season ? (
										<small className="bp-detail__rule">
											{ruleLine(reward, pass.endDate, seasonOver)}
										</small>
									) : null}
								</span>
							</li>
						))}
					</ul>
					<div className="bp-detail__act">
						{steam ? (
							<LinkSteamPanel feature={steam} />
						) : (
							<ClaimControl
								authenticated={authenticated}
								busy={busy}
								closed={closed}
								level={level}
								onClaim={onClaim}
								state={state}
							/>
						)}
					</div>
				</>
			)}
		</section>
	);
}

/** For a Steam account: Claim once earned, else what it takes to earn it.
 *  Signed out, the claim is signing in with Steam. */
function ClaimControl({
	authenticated,
	busy,
	closed,
	level,
	onClaim,
	state,
}: {
	authenticated: boolean;
	busy: boolean;
	closed: string | null;
	level: number;
	onClaim: () => void;
	state: RewardState;
}) {
	if (!authenticated && (state === "earned" || state === "locked")) {
		return <SteamSignInButton label="Sign in with Steam to claim" />;
	}
	if (state === "earned" && closed) {
		return <span className="bp-detail__state">{closed}</span>;
	}
	if (state === "earned") {
		return (
			<button
				className="rn-btn rn-btn--go"
				data-sound="none"
				disabled={busy}
				onClick={onClaim}
				type="button"
			>
				Claim
			</button>
		);
	}
	return (
		<span className="bp-detail__state" data-state={state}>
			{detailStateLine(state, level, authenticated)}
		</span>
	);
}
