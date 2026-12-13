// The final rewards of class mastery: Rank V of a class gives its Master
// title, all nine Masters give Grand Mercenary. The titles are Locker items
// (cosmetics/titles.ts), worn next to the merc's name in game chat.

import {
	CLASS_MASTERY,
	GRAND_MASTERY_TITLE,
	GRAND_MASTERY_TITLE_ID,
	type MasteryClassId,
	masterTitleId,
} from "@renown/game-data";

import { loadoutHref } from "./store-nav";

/** A gold star on a plate: the mark of a final reward. */
function RewardStar() {
	return (
		<svg
			aria-hidden="true"
			className="cm-reward__star"
			height="44"
			viewBox="0 0 44 44"
			width="44"
		>
			<path
				d="m22 6 4.7 9.6 10.6 1.5-7.7 7.5 1.8 10.5L22 30.2l-9.4 4.9 1.8-10.5-7.7-7.5 10.6-1.5z"
				fill="#fff6cf"
				stroke="#9a6a14"
				strokeLinejoin="round"
				strokeWidth="2"
			/>
		</svg>
	);
}

/** Under a class's ladder on the Loadout: its Master title, earned or not. */
export function MasteryFinalReward({
	classId,
	master,
}: {
	classId: MasteryClassId;
	master: boolean;
}) {
	const label =
		CLASS_MASTERY.find((entry) => entry.id === classId)?.label ?? classId;
	return (
		<div className="cm-reward" data-earned={master}>
			<RewardStar />
			<span className="cm-reward__text">
				<small>Final reward</small>
				<b>{label} Master title</b>
				<span>
					{master
						? "Yours. Wear it and it shows by your name in game chat."
						: "Finish all five ranks, in order, to earn it."}
				</span>
			</span>
			{master ? (
				<a
					className="rn-btn rn-btn--sm rn-btn--go"
					href={loadoutHref("title", masterTitleId(classId))}
				>
					Wear it
				</a>
			) : (
				<span className="cm-reward__tag">Rank V</span>
			)}
		</div>
	);
}

/** On the Contracts board: what the nine tracks lead to. */
export function GrandMasteryReward({
	authenticated,
	masters,
}: {
	authenticated: boolean;
	masters: number;
}) {
	const total = CLASS_MASTERY.length;
	const grand = authenticated && masters >= total;
	return (
		<div className="cm-reward cm-reward--grand" data-earned={grand}>
			<RewardStar />
			<span className="cm-reward__text">
				<small>Final rewards</small>
				<b>
					Rank V of a class: its Master title. All nine: {GRAND_MASTERY_TITLE}
				</b>
				<span>
					{authenticated
						? `${masters} of ${total} Master titles earned. Ranks go in order, I to V.`
						: "Ranks go in order, I to V. Titles show by your name in game chat."}
				</span>
			</span>
			<a
				className={`rn-btn rn-btn--sm ${grand ? "rn-btn--go" : ""}`}
				href={loadoutHref("title", grand ? GRAND_MASTERY_TITLE_ID : undefined)}
			>
				{grand ? "Wear it" : "See titles"}
			</a>
		</div>
	);
}
