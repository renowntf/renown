"use client";

// The small pieces every contract card is built from: the reset countdown,
// the pay in XP and TF2 metal, the card's title and progress, and the
// Complete stamp. contract-rotation-cards.tsx lays them out.

import {
	type RotationContract,
	type RotationReward,
	timeLeft,
} from "../contract-rotation";
import { formatMetal, metalParts } from "../cosmetics/types";
import { TfMetal } from "../tf-backpack-art";
import { formatNumber, Meter } from "./shared";

const WEEKLY_TIME = new Intl.DateTimeFormat(undefined, {
	hour: "numeric",
	minute: "2-digit",
	weekday: "long",
});
const DAILY_TIME = new Intl.DateTimeFormat(undefined, {
	hour: "numeric",
	minute: "2-digit",
});

/** "New orders in 5 h 12 m", with the reset in the reader's own time on hover. */
export function Countdown({
	at,
	lead,
	now,
	weekly = false,
}: {
	at: string;
	lead: string;
	now: number;
	weekly?: boolean;
}) {
	const time = new Date(at);
	const local = (weekly ? WEEKLY_TIME : DAILY_TIME).format(time);
	const utc = weekly ? "Tuesday 00:00 UTC" : "00:00 UTC";
	return (
		<time
			className="rot-plate rot-plate--clock"
			dateTime={at}
			title={`${utc} is ${local} your time`}
		>
			<b>
				{lead} {timeLeft(Math.max(0, time.getTime() - now))}
			</b>
		</time>
	);
}

/** One piece of TF2 metal, as the game's icon, with how many. */
function Metal({ scrap }: { scrap: number }) {
	const pieces = metalParts(scrap);
	if (pieces.length === 0) {
		return null;
	}
	return (
		<span className="rot-metal" title={`${formatMetal(scrap)} Metal`}>
			{pieces.map(({ count, kind, name }) => (
				<span className="rot-metal__piece" key={kind}>
					<TfMetal className="rot-ingot" kind={kind} />
					{count} {name}
				</span>
			))}
		</span>
	);
}

export function Pay({ reward }: { reward: RotationReward }) {
	if (reward.xp <= 0 && reward.metalScrap <= 0) {
		return null;
	}
	return (
		<span className="rot-pay">
			{reward.xp > 0 ? (
				<b className="rot-pay__xp">+{formatNumber(reward.xp)} XP</b>
			) : null}
			<Metal scrap={reward.metalScrap} />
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
		return <p className="rot-card__locked">Sign in to track this</p>;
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
