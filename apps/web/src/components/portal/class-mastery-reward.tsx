// The final rewards of class mastery: Rank V of a class gives its Master
// title and Master nameplate, all nine Masters give Grand Mercenary's. Both
// are Loadout items (cosmetics/titles.ts, cosmetics/card.ts): the title is
// worn next to the merc's name in game chat, the nameplate behind their name
// on the site.

import {
	CLASS_MASTERY,
	GRAND_MASTERY_PLATE_ID,
	GRAND_MASTERY_TITLE,
	GRAND_MASTERY_TITLE_ID,
	type MasteryClassId,
	masterPlateId,
	masterTitleId,
} from "@renown/game-data";

import { loadoutHref } from "./store-nav";

import "../../styles/mastery.css";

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

/** The nameplate itself, as it sits behind a name (cosmetics/nameplates.css). */
function RewardPlate({ look, name }: { look: string; name: string }) {
	return (
		<span
			aria-hidden="true"
			className="cos-card__plate cm-reward__plate"
			data-plate={look}
		>
			<span className="cos-name__text">{name}</span>
		</span>
	);
}

/** The Loadout links of a reward that is earned: its title and nameplate. */
function WearLinks({ plate, title }: { plate: string; title: string }) {
	return (
		<span className="cm-reward__wear">
			<a
				className="rn-btn rn-btn--sm rn-btn--go"
				href={loadoutHref("title", title)}
			>
				Wear title
			</a>
			<a
				className="rn-btn rn-btn--sm rn-btn--go"
				href={loadoutHref("nameplate", plate)}
			>
				Wear nameplate
			</a>
		</span>
	);
}

/** Under a class's ladder on the Loadout: its final reward, earned or not. */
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
				<b>{label} Master title and nameplate</b>
				<span>
					{master
						? "Yours. The title shows by your name in game chat, the nameplate behind your name on the site."
						: "Finish all five ranks, in order, to earn both."}
				</span>
			</span>
			<RewardPlate look={`${classId}-master`} name={`${label} Master`} />
			{master ? (
				<WearLinks
					plate={masterPlateId(classId)}
					title={masterTitleId(classId)}
				/>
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
					Rank V of a class: its Master title and nameplate. All nine:{" "}
					{GRAND_MASTERY_TITLE}
				</b>
				<span>
					{authenticated
						? `${masters} of ${total} classes mastered. Ranks go in order, I to V.`
						: "Ranks go in order, I to V. Titles show by your name in game chat, nameplates behind it on the site."}
				</span>
			</span>
			<RewardPlate look="grand-mercenary" name={GRAND_MASTERY_TITLE} />
			{grand ? (
				<WearLinks
					plate={GRAND_MASTERY_PLATE_ID}
					title={GRAND_MASTERY_TITLE_ID}
				/>
			) : (
				<a className="rn-btn rn-btn--sm" href={loadoutHref("title")}>
					See titles
				</a>
			)}
		</div>
	);
}
