"use client";

// The season battle pass, the Pass tab's screen (/pass): a TF2 menu sheet
// with the season's painted header, the headline reward on a profile card,
// and the reward track. The track runs left to right, one node per pass
// level, the free column above the premium one when the season shows it,
// scrolled so your level sits in the middle.
//
// The rewards are game-data's (season-pass.ts). The merc's level and claims
// come from GET /api/renown/season-pass (use-season-pass.ts); until it has
// answered the level comes from the portal snapshot and nothing can be
// claimed. Payouts are the API's: this screen only asks.

import type { BattlePassReward, PortalSnapshot } from "@renown/game-data";
import {
	battlePassDaysLeft,
	battlePassSeasonAt,
	isBattlePassOver,
	passForSeason,
	passHeadline,
	premiumColumnOf,
	seasonDisplayLabel,
} from "@renown/game-data";
import { useMemo } from "react";
import { toast } from "sonner";

import { reloadMyCosmetics } from "../cosmetics/my-cosmetics";
import { useReducedMotion } from "../cosmetics/use-motion";
import { useClock } from "../playlist-data";
import { cellRewards, cellState, rewardState } from "../season-pass-view";
import { playSound } from "../sound";
import { useSeasonPass } from "../use-season-pass";
import { PassDetail } from "./season-pass-detail";
import { PassHead } from "./season-pass-head";
import {
	useLevelUp,
	usePassSelection,
	useTrackScroll,
} from "./season-pass-hooks";
import { itemName } from "./season-pass-item";
import { passLevel } from "./season-pass-level";
import { HeadlineShow } from "./season-pass-show";
import { RewardTrack } from "./season-pass-track";
import {
	claimByLine,
	claimedWords,
	claimsClosedLine,
} from "./season-pass-words";
import { AuthStrip } from "./shared";

import "../../styles/season-pass.css";

interface SeasonPassProps {
	authenticated: boolean;
	snapshot: PortalSnapshot;
	/** The signed-in merc, or null. */
	steamId: string | null;
}

/** The Pass tab: the sheet, under the sign-in strip for a guest. */
export function SeasonPassSheet(props: SeasonPassProps) {
	return (
		<div className="rn-view">
			{props.authenticated ? null : <AuthStrip what="climb the season pass" />}
			<PassSheet {...props} />
		</div>
	);
}

function PassSheet({ authenticated, snapshot, steamId }: SeasonPassProps) {
	const clock = useClock();
	const reduced = useReducedMotion();
	const { again, busy, claim, source, state, steam } = useSeasonPass(
		authenticated,
		snapshot.season.id
	);
	const claimsOpen = source === "api" && steam === null;
	const closed = claimsClosedLine(source);

	const season = useMemo(
		() =>
			clock === null
				? snapshot.season
				: battlePassSeasonAt(snapshot.season, new Date(clock), state?.seasonId),
		[clock, snapshot.season, state?.seasonId]
	);
	const pass = useMemo(
		() => passForSeason(season, { theme: state?.theme ?? undefined }),
		[season, state?.theme]
	);
	const headline = useMemo(() => passHeadline(pass), [pass]);
	const seasonLabel =
		season === snapshot.season
			? seasonDisplayLabel(snapshot.season, snapshot.seasonalTheme)
			: pass.label;
	const daysLeft =
		clock === null ? null : battlePassDaysLeft(pass, new Date(clock));
	const seasonOver = clock !== null && isBattlePassOver(pass, new Date(clock));

	// Level and XP: the pass API's, else the snapshot's season XP.
	const progress = passLevel(
		pass.levels,
		state,
		authenticated,
		snapshot.progression
	);
	const { level } = progress;

	// The season config's switch (Renown Plus is not on sale: hidden unless
	// Admin turns it on), or the pass API's answer, which reads the same.
	const premiumColumn =
		state?.premiumColumn ?? premiumColumnOf(snapshot.season);
	const premiumOpen = premiumColumn === "on" && state?.premium === true;
	const claimed = useMemo(() => new Set(state?.claimed), [state?.claimed]);
	const stateOf = (reward: BattlePassReward) =>
		rewardState(reward, level, claimed, premiumOpen);

	const claimable = pass.rewards.filter(
		(reward) =>
			stateOf(reward) === "earned" &&
			(reward.track === "free" || premiumColumn !== "hidden")
	);

	const [selected, select] = usePassSelection(level, pass.levels);
	const levelUp = useLevelUp(level, pass.seasonId, source, steamId);
	const { nudge, track } = useTrackScroll(level, pass.seasonId, reduced);

	async function claimRewards(rewards: readonly BattlePassReward[]) {
		const ids = rewards
			.filter((reward) => stateOf(reward) === "earned")
			.map((reward) => reward.id);
		if (ids.length === 0) {
			return;
		}
		const { done, kept, steam: needs } = await claim(ids);
		if (needs) {
			return;
		}
		const first = rewards.find((reward) => reward.id === ids[0]);
		const words = claimedWords(
			done,
			ids.length,
			first ? itemName(first, seasonOver) : "",
			kept.map(({ reason, rewardId }) => {
				const reward = rewards.find((entry) => entry.id === rewardId);
				return {
					name: reward
						? `${itemName(reward, seasonOver)} (level ${reward.level})`
						: rewardId,
					reason,
				};
			})
		);
		if (done > 0) {
			// Bars and items: the purse, the Store and the Loadout show them.
			reloadMyCosmetics();
			playSound("item-pick");
			toast.success(words);
		} else {
			playSound("error");
			toast.error(words);
		}
	}

	const claimBy =
		claimable.length > 0 && claimsOpen
			? claimByLine(pass.endDate, seasonOver)
			: null;
	const selectedRewards = cellRewards(pass, selected.level, selected.track);

	return (
		<section
			aria-label={`${pass.name} season pass`}
			className="bp bp--season"
			data-premium={premiumColumn}
			data-theme={pass.theme}
		>
			<PassHead
				authenticated={authenticated}
				daysLeft={daysLeft}
				pass={pass}
				progress={progress}
				seasonLabel={seasonLabel}
			/>

			{levelUp === null ? null : (
				<p className="bp-levelup" role="status">
					Level {levelUp}. New rewards are waiting on the track.
				</p>
			)}
			<HeadlineShow
				busy={busy}
				claimable={claimsOpen}
				displayName={
					(authenticated && snapshot.profile.displayName) || "Your name"
				}
				headline={headline}
				headlineState={cellState(headline.map(stateOf))}
				onClaim={() => claimRewards(headline)}
				pass={pass}
				playEffect={!reduced}
				seasonOver={seasonOver}
			/>

			<RewardTrack
				claimsOpen={claimsOpen}
				level={level}
				nudge={nudge}
				onSelect={select}
				pass={pass}
				premiumColumn={premiumColumn}
				seasonOver={seasonOver}
				selected={selected}
				stateOf={stateOf}
				track={track}
			/>

			<PassDetail
				authenticated={authenticated}
				busy={busy}
				closed={closed}
				level={selected.level}
				onClaim={() => claimRewards(selectedRewards)}
				pass={pass}
				rewards={selectedRewards}
				seasonOver={seasonOver}
				state={cellState(selectedRewards.map(stateOf))}
				steam={steam}
			/>

			<footer className="bp-foot">
				<p role="status">{source === "down" ? closed : claimBy}</p>
				{source === "down" ? (
					<button className="rn-btn rn-btn--sm" onClick={again} type="button">
						Try again
					</button>
				) : null}
				{claimable.length > 0 && claimsOpen ? (
					<button
						className="rn-btn rn-btn--go rn-btn--sm"
						data-sound="none"
						disabled={busy}
						onClick={() => claimRewards(claimable)}
						type="button"
					>
						Claim all ({claimable.length})
					</button>
				) : null}
			</footer>
		</section>
	);
}
