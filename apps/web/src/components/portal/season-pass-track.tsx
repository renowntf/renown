// The season pass reward track: fifty level nodes, the free column above the
// premium one, each cell a button that picks its rewards.

import type {
	BattlePassDefinition,
	BattlePassReward,
	BattlePassTrack,
	PremiumColumnMode,
} from "@renown/game-data";
import { BATTLE_PASS_LEVELS } from "@renown/game-data";
import type { RefObject } from "react";

import {
	BATTLE_PASS_KIND_NAMES,
	cellRewards,
	cellState,
	type RewardState,
} from "../season-pass-view";
import { PassRewardArt } from "./pass-reward-art";
import type { Selection } from "./season-pass-hooks";
import { itemName, qualityColor } from "./season-pass-item";
import { PLUS_NOTE, STATE_WORDS } from "./season-pass-words";

const LEVELS = Array.from(
	{ length: BATTLE_PASS_LEVELS },
	(_, index) => index + 1
);

function TrackCell({
	background,
	level,
	onSelect,
	rewards,
	seasonOver,
	selected,
	stateOf,
	track,
}: {
	background: string;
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
	const more = rewards.length - 1;
	return (
		<button
			aria-label={`Level ${level}, ${track === "free" ? "free" : "Renown Plus"}: ${rewards
				.map((reward) => itemName(reward, seasonOver))
				.join(", ")}. ${STATE_WORDS[state]}.`}
			aria-pressed={selected}
			className="bp-cell"
			data-headline={main.headline ? "" : undefined}
			data-sound={state === "earned" ? "item-hover" : undefined}
			data-state={state}
			data-track={track}
			onClick={() => onSelect({ level, track })}
			type="button"
		>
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
			<span className="bp-cell__state">{STATE_WORDS[state]}</span>
		</button>
	);
}

export function RewardTrack({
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
					{LEVELS.map((lv) => {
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
					})}
				</ol>
			</div>
			{premiumColumn === "preview" ? (
				<p className="bp-plusnote">
					<b>{PLUS_NOTE}.</b>
				</p>
			) : null}
		</section>
	);
}
