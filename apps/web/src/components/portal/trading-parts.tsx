"use client";

// The frame of the trading post: its title line, the screens it shows before
// the board is open, your trade link, and the strips above the offers.

import type { LiveTradeInvite } from "@renown/game-data";
import type { ReactNode } from "react";

import { Face } from "./trade-parts";

export function TopLine({ children }: { children?: ReactNode }) {
	return (
		<div className="tp-top">
			<div>
				<p className="rn-eyebrow">Mann Co. Trading Post</p>
				<h2>Swap tokens with other mercs</h2>
			</div>
			{children}
		</div>
	);
}

/** Signed out: what the trading post is, and nothing to trade yet. */
export function PostSignedOut() {
	return (
		<section className="tp" data-testid="trading-post">
			<TopLine />
		</section>
	);
}

/** The trading post is not open in this season yet. */
export function PostClosed() {
	return (
		<section className="tp" data-testid="trading-post">
			<TopLine />
			<div className="rn-empty tp-closed">
				<span className="rn-stamp">Opens later in Season 0</span>
				<strong>The counter is still being built</strong>
			</div>
		</section>
	);
}

/** The board is on its way, or did not come. */
export function PostLoading({
	failed,
	onRetry,
}: {
	failed: boolean;
	onRetry: () => void;
}) {
	return (
		<section className="tp" data-testid="trading-post">
			<TopLine />
			<div aria-live="polite" className="rn-empty" role="status">
				<strong>
					{failed
						? "The trading post did not answer"
						: "Opening the trading post"}
				</strong>
				{failed ? (
					<button className="rn-btn rn-btn--sm" onClick={onRetry} type="button">
						Try again
					</button>
				) : null}
			</div>
		</section>
	);
}

/** Your own trade link, to hand to another merc. */
export function LinkStub({
	copied,
	link,
	onCopy,
}: {
	copied: boolean;
	link: string;
	onCopy: () => void;
}) {
	return (
		<div className="rn-stub tp-link">
			<span>Your trade link</span>
			<b>{link.replace(/^https?:\/\//, "")}</b>
			<button
				className="rn-btn rn-btn--sm"
				data-sound="item-paper"
				onClick={onCopy}
				type="button"
			>
				{copied ? "Copied" : "Copy"}
			</button>
		</div>
	);
}

/** The strips above the offers: why you cannot trade, and who is waiting. */
export function TradeStrips({
	blocked,
	blockedReason,
	busy,
	invites,
	liveId,
	onGoLive,
	onTurnDown,
}: {
	blocked: boolean;
	blockedReason: string | null;
	/** The offer, merc or invite a call is out for. */
	busy: string | null;
	invites: readonly LiveTradeInvite[];
	liveId: string | null;
	/** Opens the counter of this live trade. */
	onGoLive: (tradeId: string) => void;
	onTurnDown: (invite: LiveTradeInvite) => void;
}) {
	return (
		<>
			{blockedReason ? (
				<p className="tp-strip tp-strip--red" role="status">
					<strong>You cannot trade yet</strong>
					<span>{blockedReason}</span>
				</p>
			) : null}

			{invites.map((invite) => (
				<div
					className="tp-strip tp-strip--blu"
					data-testid="trade-invite"
					key={invite.id}
					role="status"
				>
					<Face player={invite.partner} team="blu" />
					<p>
						<strong>{invite.partner.displayName} wants to trade live</strong>
					</p>
					<button
						className="rn-btn rn-btn--sm"
						disabled={busy === invite.id}
						onClick={() => onTurnDown(invite)}
						type="button"
					>
						Not now
					</button>
					<button
						className="rn-btn rn-btn--sm rn-btn--go"
						data-sound="panel-open"
						disabled={blocked}
						onClick={() => onGoLive(invite.id)}
						type="button"
					>
						Go to the counter
					</button>
				</div>
			))}

			{liveId ? (
				<div className="tp-strip tp-strip--blu" role="status">
					<p>
						<strong>You have a live trade open</strong>
					</p>
					<button
						className="rn-btn rn-btn--sm rn-btn--go"
						data-sound="panel-open"
						onClick={() => onGoLive(liveId)}
						type="button"
					>
						Back to the counter
					</button>
				</div>
			) : null}
		</>
	);
}
