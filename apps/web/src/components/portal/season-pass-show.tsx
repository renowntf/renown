// The season pass sheet's headline reward: the items of the last level worn on a
// profile card, listed beside it with a claim button once earned.

import {
	type BattlePassDefinition,
	type BattlePassReward,
	cosmeticItem,
} from "@renown/game-data";

import { ProfileCard } from "../cosmetics/profile-card";
import {
	type CardLook,
	PROFILE_EFFECT_IDS,
	type ProfileEffectId,
} from "../cosmetics/types";
import { BATTLE_PASS_KIND_NAMES, type RewardState } from "../season-pass-view";
import { knownFrame, PassRewardArt } from "./pass-reward-art";
import { RewardName } from "./season-pass-item";

import "../../styles/season-pass.css";

function isProfileEffect(look: string | undefined): look is ProfileEffectId {
	return !!look && (PROFILE_EFFECT_IDS as readonly string[]).includes(look);
}

/** A card look wearing the headline items, for the showcase. */
export function headlineLook(
	headline: readonly BattlePassReward[],
	displayName: string,
	banner: string
): CardLook {
	const look: CardLook = { banner, displayName };
	for (const reward of headline) {
		if (reward.kind === "frame") {
			look.frame = knownFrame(reward.look);
		} else if (
			reward.kind === "profileEffect" &&
			isProfileEffect(reward.look)
		) {
			look.profileEffect = reward.look;
		} else if (reward.kind === "paint" && reward.colors?.[0]) {
			look.nameColor = reward.colors[0];
			// As it is worn: a reward's own second colour can be only the shade
			// of its picture.
			look.nameColor2 = cosmeticItem(reward.cosmeticId)?.color2;
		} else if (reward.kind === "title") {
			look.title = reward.label;
		}
	}
	return look;
}

export function HeadlineShow({
	busy,
	claimable,
	displayName,
	headline,
	headlineState,
	onClaim,
	pass,
	playEffect,
	seasonOver,
}: {
	busy: boolean;
	/** False for an account without Steam: the sheet's detail asks for it. */
	claimable: boolean;
	displayName: string;
	headline: readonly BattlePassReward[];
	headlineState: RewardState;
	onClaim: () => void;
	pass: BattlePassDefinition;
	playEffect: boolean;
	seasonOver: boolean;
}) {
	return (
		<section aria-label="Headline reward" className="bp-show">
			<div className="bp-show__card">
				<ProfileCard
					look={headlineLook(headline, displayName, pass.art.background)}
					playEffect={playEffect}
					size="card"
				/>
			</div>
			<div className="bp-show__text">
				<p className="bp-show__kicker">Level {pass.levels} · Headline reward</p>
				<h3>Finish the season in style</h3>
				<ul>
					{headline.map((reward) => (
						<li key={reward.id}>
							<PassRewardArt
								background={pass.art.background}
								reward={reward}
								size={44}
							/>
							<span>
								<RewardName reward={reward} seasonOver={seasonOver} />
								<small>
									{BATTLE_PASS_KIND_NAMES[reward.kind]} · {reward.detail}
								</small>
							</span>
						</li>
					))}
				</ul>
				{headlineState === "earned" && claimable ? (
					<button
						className="rn-btn rn-btn--go rn-btn--sm"
						data-sound="none"
						disabled={busy}
						onClick={onClaim}
						type="button"
					>
						Claim the headline reward
					</button>
				) : (
					<p className="bp-show__state">
						{headlineState === "claimed"
							? "Yours. It turns Vintage when the season ends."
							: `Free for every merc who reaches level ${pass.levels}.`}
					</p>
				)}
			</div>
		</section>
	);
}
