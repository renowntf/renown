// The season pass reward track: one node per pass level, the free column above the
// premium one, each cell a button that picks its rewards.

import type {
	BattlePassDefinition,
	BattlePassReward,
	BattlePassTrack,
	PremiumColumnMode,
} from "@renown/game-data";
import type { RefObject } from "react";

import {
	BATTLE_PASS_KIND_NAMES,
	cellRewards,
	cellState,
	type RewardState,
} from "../season-pass-view";
import { NewMark } from "../shell/new-mark";
import { PassRewardArt } from "./pass-reward-art";
import type { Selection } from "./season-pass-hooks";
import { itemName, qualityColor } from "./season-pass-item";
import { stateWord } from "./season-pass-words";

import "../../styles/season-pass.css";

function TrackCell({
	background,
	claimsOpen,
	level,
	onSelect,
	rewards,
	seasonOver,
	selected,
	stateOf,
	track,
}: {
	background: string;
	claimsOpen: boolean;
	level: number;
	onSelect: (selection: Selection) => void;
	rewards: readonly BattlePassReward[];
	seasonOver: boolean;
	selected: boolean;
	stateOf: (reward: BattlePassReward) => RewardState;
	track: BattlePassTrack;
}) {
	const main = rewards[0];
	if (!main) {
		return (
			<span
				aria-hidden="true"
				className="bp-cell bp-cell--empty"
				data-track={track}
			/>
		);
	}
	const state = cellState(rewards.map(stateOf));
	const word = stateWord(state, claimsOpen);
	const more = rewards.length - 1;
	return (
		<button
			aria-label={`Level ${level}, ${track === "free" ? "free" : "Renown Plus"}: ${rewards
				.map((reward) => itemName(reward, seasonOver))
				.join(", ")}. ${word}.`}
			aria-pressed={selected}
			className="bp-cell"
			data-headline={main.headline ? "" : undefined}
			data-sound={state === "earned" && claimsOpen ? "item-hover" : undefined}
			data-state={state}
			data-track={track}
			onClick={() => onSelect({ level, track })}
			type="button"
		>
			{/* Earned and waiting to be claimed: the game's "!" until it is. */}
			{state === "earned" && claimsOpen ? <NewMark thing /> : null}
			<PassRewardArt background={background} reward={main} size={52} />
			<span
				className="bp-cell__name"
				style={{ color: qualityColor(main, seasonOver) }}
			>
				{main.label}
			</span>
			<span className="bp-cell__more">
				{more > 0 ? `+ ${more} more` : BATTLE_PASS_KIND_NAMES[main.kind]}
			</span>
			<span className="bp-cell__state">{word}</span>
		</button>
	);
}

export function RewardTrack({
	claimsOpen,
	level,
	nudge,
	onSelect,
	pass,
	premiumColumn,
	seasonOver,
	selected,
	stateOf,
	track,
}: {
	/** False while the account cannot claim (no Steam). */
	claimsOpen: boolean;
	level: number | null;
	nudge: (direction: -1 | 1) => void;
	onSelect: (selection: Selection) => void;
	pass: BattlePassDefinition;
	premiumColumn: PremiumColumnMode;
	seasonOver: boolean;
	selected: Selection;
	stateOf: (reward: BattlePassReward) => RewardState;
	track: RefObject<HTMLOListElement | null>;
}) {
	const tracks: readonly BattlePassTrack[] =
		premiumColumn === "hidden" ? ["free"] : ["free", "premium"];
	return (
		<section aria-label="Reward track" className="bp-trackwrap">
			<div className="bp-trackwrap__bar">
				<p>
					<b>Reward track</b>
				</p>
				<div className="bp-trackwrap__nav">
					<button
						aria-label="Earlier levels"
						className="rn-btn rn-btn--sm"
						onClick={() => nudge(-1)}
						type="button"
					>
						Earlier
					</button>
					<button
						aria-label="Later levels"
						className="rn-btn rn-btn--sm"
						onClick={() => nudge(1)}
						type="button"
					>
						Later
					</button>
				</div>
			</div>
			<div className="bp-trackwrap__body">
				<div aria-hidden="true" className="bp-rowlabels">
					<span className="bp-rowlabels__lv">Level</span>
					<span>Free</span>
					{premiumColumn === "hidden" ? null : <span>Renown Plus</span>}
				</div>
				<ol aria-label="Season pass levels" className="bp-track" ref={track}>
					{Array.from({ length: pass.levels }, (_, index) => index + 1).map(
						(lv) => {
							const reached = level !== null && lv <= level;
							return (
								<li
									className="bp-lv"
									data-level={lv}
									data-milestone={lv % 10 === 0 ? "" : undefined}
									data-now={lv === level ? "" : undefined}
									data-reached={reached ? "" : undefined}
									key={lv}
								>
									<span className="bp-node">
										<b>{lv}</b>
									</span>
									{tracks.map((column) => (
										<TrackCell
											background={pass.art.background}
											claimsOpen={claimsOpen}
											key={column}
											level={lv}
											onSelect={onSelect}
											rewards={cellRewards(pass, lv, column)}
											seasonOver={seasonOver}
											selected={
												selected.level === lv && selected.track === column
											}
											stateOf={stateOf}
											track={column}
										/>
									))}
								</li>
							);
						}
					)}
				</ol>
			</div>
		</section>
	);
}
