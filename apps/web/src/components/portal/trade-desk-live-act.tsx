"use client";

// The buttons under a live trade: ready up, confirm, or once the trade is
// over, what came of it.

import type {
	LiveTrade,
	PortalSnapshot,
	TradePlayer,
	TradeStack,
} from "@renown/game-data";

import type { LiveTradeAction } from "../use-trades";
import { type LiveStep, swapLine } from "./trade-desk-rules";
import { StackRow } from "./trade-parts";

/** The trade has closed: the receipt, or why nothing moved. */
function LiveOver({
	mine,
	onClose,
	onOfferInstead,
	snapshot,
	trade,
}: {
	mine: readonly TradeStack[];
	onClose: () => void;
	onOfferInstead: (partner: TradePlayer, give: readonly TradeStack[]) => void;
	snapshot: PortalSnapshot;
	trade: LiveTrade;
}) {
	return (
		<div className="td-act" data-testid="trade-over">
			{trade.status === "complete" ? (
				<div className="rn-paper td-receipt">
					<p className="rn-eyebrow">Now in your backpack</p>
					<StackRow
						empty="Nothing: this was a gift."
						snapshot={snapshot}
						stacks={trade.them.items}
					/>
				</div>
			) : (
				<p className="td-warn" role="status">
					{trade.note ?? "The trade was called off. Nothing moved."}
				</p>
			)}
			<div className="td-act__row">
				{trade.status === "complete" ? null : (
					<button
						className="rn-btn"
						onClick={() => onOfferInstead(trade.partner, mine)}
						type="button"
					>
						Send an offer instead
					</button>
				)}
				<button
					className="rn-btn rn-btn--go"
					data-sound="panel-close"
					onClick={onClose}
					type="button"
				>
					Done
				</button>
			</div>
		</div>
	);
}

/** The trade is open: what to do next, and the button that does it. */
function LiveSteps({
	busy,
	line,
	mine,
	onPress,
	pending,
	step,
	theirs,
}: {
	busy: boolean;
	line: string;
	mine: readonly TradeStack[];
	onPress: (action: LiveTradeAction) => void;
	/** Your side is still on its way to the counter. */
	pending: boolean;
	step: LiveStep;
	theirs: readonly TradeStack[];
}) {
	return (
		<div className="td-act">
			<p
				aria-live="polite"
				className={`td-line td-line--${step}`}
				role="status"
			>
				{line}
			</p>
			<div className="td-act__row">
				{step === "confirm" ? (
					<button
						className="rn-btn rn-btn--gold td-act__main"
						data-sound="none"
						data-testid="trade-confirm"
						disabled={busy}
						onClick={() => onPress({ kind: "confirm" })}
						type="button"
					>
						Make trade
						<small>{swapLine(mine, theirs)}</small>
					</button>
				) : null}
				{step === "hold" || step === "sent" || step === "confirm" ? (
					<button
						className="rn-btn"
						data-testid="trade-unready"
						disabled={busy}
						onClick={() => onPress({ kind: "ready", ready: false })}
						type="button"
					>
						Not ready
					</button>
				) : (
					<button
						className="rn-btn rn-btn--go td-act__main"
						data-testid="trade-ready"
						disabled={busy || step !== "ready" || pending}
						onClick={() => onPress({ kind: "ready", ready: true })}
						type="button"
					>
						Ready to trade
						<small>{swapLine(mine, theirs)}</small>
					</button>
				)}
			</div>
		</div>
	);
}

export function LiveActions({
	busy,
	line,
	mine,
	onClose,
	onOfferInstead,
	onPress,
	pending,
	snapshot,
	step,
	trade,
}: {
	busy: boolean;
	line: string;
	mine: readonly TradeStack[];
	onClose: () => void;
	onOfferInstead: (partner: TradePlayer, give: readonly TradeStack[]) => void;
	onPress: (action: LiveTradeAction) => void;
	pending: boolean;
	snapshot: PortalSnapshot;
	step: LiveStep;
	trade: LiveTrade;
}) {
	if (trade.closedAt !== null) {
		return (
			<LiveOver
				mine={mine}
				onClose={onClose}
				onOfferInstead={onOfferInstead}
				snapshot={snapshot}
				trade={trade}
			/>
		);
	}
	return (
		<LiveSteps
			busy={busy}
			line={line}
			mine={mine}
			onPress={onPress}
			pending={pending}
			step={step}
			theirs={trade.them.items}
		/>
	);
}
