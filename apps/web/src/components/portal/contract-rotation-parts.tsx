"use client";

// The small pieces every contract card is built from: the pay in XP and
// Australium bars, the card's title and progress, and the Complete stamp.
// contract-rotation-cards.tsx lays them out.

import type { RotationContract, RotationReward } from "../contract-rotation";
import { BarAmount } from "../tf-backpack-art";
import { formatNumber, Meter, MVM_CASH_IMAGE_URL } from "./shared";

export function Pay({ reward }: { reward: RotationReward }) {
	if (reward.xp <= 0 && reward.bars <= 0) {
		return null;
	}
	return (
		<span className="rot-pay">
			{reward.xp > 0 ? (
				<b className="rot-pay__xp">
					{/* biome-ignore lint/performance/noImgElement: small local icon */}
					<img alt="" height={20} src={MVM_CASH_IMAGE_URL} width={20} />
					{`+${formatNumber(reward.xp)} XP`}
				</b>
			) : null}
			{reward.bars > 0 ? (
				<BarAmount amount={reward.bars} className="rot-bars" />
			) : null}
		</span>
	);
}

function Progress({
	authenticated,
	contract,
}: {
	authenticated: boolean;
	contract: RotationContract;
}) {
	if (!authenticated) {
		return <p className="rot-card__locked">Sign in to see your progress</p>;
	}
	return (
		<div className="rot-card__progress">
			<Meter max={contract.goal} value={contract.progress} />
			<small>
				{formatNumber(contract.progress)} / {formatNumber(contract.goal)}
			</small>
		</div>
	);
}

/** The card's middle: the title, what to do, and how far along. */
export function CardBody({
	authenticated,
	contract,
}: {
	authenticated: boolean;
	contract: RotationContract;
}) {
	return (
		<div className="rot-card__body">
			<h3 className="rot-card__title">{contract.title}</h3>
			{contract.description ? (
				<p className="rot-card__objective">{contract.description}</p>
			) : null}
			<Progress authenticated={authenticated} contract={contract} />
		</div>
	);
}

/** The rubber stamp on a finished card or the earned weekly star. */
export function DoneStamp({ children }: { children: string }) {
	return <span className="rn-stamp rot-stamp">{children}</span>;
}
