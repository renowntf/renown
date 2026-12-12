"use client";

// The plate under the ConTracker: which plating it wears and how far the
// next one is (contracker-tier.ts). The bar is the game's own contract
// progress bar from questmappanel.res: a cream fill (251 235 202) on a cream
// track at 20%, the count centred on it and printed black where the fill is.
// The four platings sit beside it, the ones reached lit. Signed out, it says
// what upgrades the device; signed in, it waits for the real count and shows
// nothing until then. Styles: styles/rotation/contracker-tier.css.

import type { CSSProperties } from "react";

import { classes } from "./contracker-screen";
import { TIERS, type Tier, type TierStanding } from "./contracker-tier";

function Ladder({ index }: { index: number }) {
	return (
		<ol aria-hidden="true" className="ct-plate__ladder">
			{TIERS.map((tier, i) => (
				<li
					className={classes(
						`ct-plate__rung ct-plate__rung--${tier.id}`,
						i <= index && "is-reached",
						i === index && "is-here"
					)}
					key={tier.id}
					title={`${tier.name}: ${tier.at} contracts`}
				>
					<i />
					<span>{tier.name}</span>
				</li>
			))}
		</ol>
	);
}

function Bar({ standing }: { standing: TierStanding }) {
	const { finished, next, share } = standing;
	const words = next
		? `${finished} / ${next.at} contracts`
		: `${finished} contracts`;
	return (
		<span
			className="ct-plate__bar"
			style={{ "--ct-fill": `${share}%` } as CSSProperties}
		>
			<span className="ct-plate__words">{words}</span>
			<span aria-hidden="true" className="ct-plate__fill">
				<span className="ct-plate__words">{words}</span>
			</span>
		</span>
	);
}

/** What the next plating takes, in words. */
function nextWords(standing: TierStanding): string {
	const { finished, next } = standing;
	if (!next) {
		return "Fully plated";
	}
	const left = next.at - finished;
	return `${left} more for ${next.name}`;
}

export function TierPlate({
	authenticated,
	rise,
	standing,
}: {
	authenticated: boolean;
	/** The plating it wore before, while the level-up moment plays. */
	rise: Tier | null;
	/** The merc's standing, or null while the count is not in. */
	standing: TierStanding | null;
}) {
	if (!authenticated) {
		// A div, not a p: the ladder is a list, and a list ends a p in the
		// HTML the server sends, so the browser could not take it over.
		return (
			<div className="ct-plate ct-plate--out">
				<span className="ct-plate__name">
					<small>ConTracker</small>
					<b className="ct-plate__tier--gravel">Gravel</b>
				</span>
				<span className="ct-plate__note">
					Sign in: finished contracts re-plate it Bronze, Silver, then
					Australium
				</span>
				<Ladder index={0} />
			</div>
		);
	}
	if (!standing) {
		return null;
	}
	const { tier, index } = standing;
	return (
		<section
			aria-label={`ConTracker plating: ${tier.name}. ${nextWords(standing)}`}
			className={classes("ct-plate", rise !== null && "is-rising")}
		>
			<span className="ct-plate__name">
				<small>{rise ? "Upgraded" : "ConTracker"}</small>
				<b className={`ct-plate__tier--${tier.id}`}>{tier.name}</b>
			</span>
			<span className="ct-plate__progress">
				<Bar standing={standing} />
				<small className="ct-plate__next">{nextWords(standing)}</small>
			</span>
			<Ladder index={index} />
		</section>
	);
}
