// The merc in the community fight: what they dealt, their place among the
// mercs who fought, and the reward they work toward. A guest gets one line
// and the Steam sign-in, an account without Steam the same with Connect Steam.

import type { MouseEvent } from "react";

import { keepPageForSteam } from "@/lib/return-path";

import { SkelLines } from "../skeleton-bars";
import {
	goConnectSteam,
	steamLinkUrl,
	steamSignInUrl,
} from "../steam-sign-in-button";
import { fmt } from "./community-words";
import { fightOver, ordinal } from "./fight-facts";
import { fightStops, nextStop } from "./fight-track";
import type { CommunityGoalEntry } from "./use-community-goals";

/** A plain click may ask to confirm first; a click that asks for a new tab or
 * window keeps the browser's own way, and the API asks there. */
function connectInPlace(event: MouseEvent<HTMLAnchorElement>) {
	if (
		event.button !== 0 ||
		event.metaKey ||
		event.ctrlKey ||
		event.shiftKey ||
		event.altKey
	) {
		return;
	}
	event.preventDefault();
	goConnectSteam();
}

export function FightSignIn({
	connect = false,
}: {
	/** Signed in already: connects Steam to that account. */
	connect?: boolean;
}) {
	return (
		<a
			className="rn-btn rn-btn--go rn-btn--xl cf-signin"
			href={connect ? steamLinkUrl() : steamSignInUrl()}
			onClick={connect ? connectInPlace : keepPageForSteam}
		>
			{connect ? "Connect Steam" : "Sign in with Steam"}
		</a>
	);
}

export function FightYou({
	authenticated,
	entry,
	onRetry,
}: {
	authenticated: boolean;
	entry: CommunityGoalEntry;
	/** Asks again, when the answer with the merc in it did not come. */
	onRetry?: () => void;
}) {
	const { contributors, definition, me, needsSteam, state } = entry;
	const over = fightOver(state);
	if (!me) {
		if (authenticated && needsSteam) {
			return (
				<section aria-label="You" className="cf-you is-guest">
					<h2>Your hits count. Connect Steam to keep them.</h2>
					<FightSignIn connect />
				</section>
			);
		}
		if (authenticated && onRetry) {
			return (
				<section aria-label="You" className="cf-you is-guest">
					<h2>Could not load your damage.</h2>
					<button
						className="rn-btn rn-btn--xl cf-signin"
						onClick={onRetry}
						type="button"
					>
						Try again
					</button>
				</section>
			);
		}
		// Signed in, but the answer with the merc in it is still on its way.
		if (authenticated) {
			return (
				<section aria-label="You" className="cf-you is-waiting">
					<SkelLines
						height={26}
						label="Counting your damage"
						widths={["44%", "72%"]}
					/>
				</section>
			);
		}
		return (
			<section aria-label="You" className="cf-you is-guest">
				<h2>
					{over
						? "Sign in to see what you dealt."
						: "Your hits count. Sign in to keep them."}
				</h2>
				<FightSignIn />
			</section>
		);
	}
	const next = nextStop(fightStops(definition), me.damage, over);
	return (
		<section aria-label="You" className="cf-you">
			<dl className="cf-you__facts">
				<div className="cf-you__fact">
					<dt>damage dealt</dt>
					<dd className="cf-num">{fmt(me.damage)}</dd>
				</div>
				{me.rank === null ? null : (
					<div className="cf-you__fact">
						<dt>
							of {fmt(contributors)} {contributors === 1 ? "merc" : "mercs"}
						</dt>
						<dd className="cf-num">{ordinal(me.rank)}</dd>
					</div>
				)}
			</dl>
			{next ? (
				<div className="cf-next">
					{/* biome-ignore lint/performance/noImgElement: local icon */}
					<img
						alt=""
						className={next.metal}
						height={132}
						src={next.icon}
						width={148}
					/>
					<div>
						<h3>{next.title}</h3>
						{next.share === null ? null : (
							<div aria-hidden="true" className="cf-next__bar">
								<i style={{ width: `${next.share * 100}%` }} />
							</div>
						)}
						<p>{next.line}</p>
					</div>
				</div>
			) : null}
		</section>
	);
}
