"use client";

// The trade offers of the trading post: the three boxes, and each offer in
// them as a Mann Co. waybill.

import type {
	PortalSnapshot,
	TradeOffer,
	TradeOfferStatus,
} from "@renown/game-data";

import { useTabSlide } from "../tab-slide";
import { countLine, Face, StackRow, timeAway, timeSince } from "./trade-parts";
import type { OfferBox, OfferBoxEntry } from "./trading-model";

export type OfferAnswer = "accept" | "cancel" | "decline";

const STAMPS: Readonly<Record<Exclude<TradeOfferStatus, "open">, string>> = {
	accepted: "Accepted",
	cancelled: "Cancelled",
	countered: "Countered",
	declined: "Declined",
	expired: "Expired",
	failed: "Fell through",
};

function slipHeadline(offer: TradeOffer): string {
	return `${offer.incoming ? "From" : "To"} ${offer.partner.displayName}`;
}

/** One trade offer, as a Mann Co. waybill. */
function OfferSlip({
	asking,
	blocked,
	busy,
	now,
	offer,
	onAnswer,
	onAsk,
	onCounter,
	onReport,
	snapshot,
}: {
	/** Accept was pressed once: the slip asks to be sure. */
	asking: boolean;
	blocked: boolean;
	busy: boolean;
	now: number;
	offer: TradeOffer;
	onAnswer: (action: OfferAnswer) => void;
	onAsk: (asking: boolean) => void;
	onCounter: () => void;
	/** Opens the sheet to report or block who sent it. */
	onReport: () => void;
	snapshot: PortalSnapshot;
}) {
	const open = offer.status === "open";
	const gift = offer.theirItems.length === 0;
	const waits =
		open && offer.waitsUntil !== null && Date.parse(offer.waitsUntil) > now
			? offer.waitsUntil
			: null;
	return (
		<li
			className={`rn-paper tp-slip ${open ? "" : "is-closed"}`}
			data-status={offer.status}
			data-testid="trade-offer"
		>
			<header>
				<span className="tp-slip__no">
					Offer No. {String(offer.number).padStart(4, "0")}
				</span>
				{offer.counterOf ? (
					<span className="rn-tag rn-tag--gold">Counter offer</span>
				) : null}
				<time dateTime={offer.createdAt}>
					Sent {timeSince(offer.createdAt, now)}
				</time>
			</header>
			<div className="tp-slip__who">
				<Face player={offer.partner} team="blu" />
				<p>
					<b>{slipHeadline(offer)}</b>
					<small>
						{offer.partner.seasonLevel === null
							? "New merc"
							: `Season Lv ${offer.partner.seasonLevel}`}
						{open ? ` · Expires ${timeAway(offer.expiresAt, now)}` : null}
					</small>
				</p>
				{open ? null : (
					<span className={`rn-stamp tp-slip__stamp is-${offer.status}`}>
						{STAMPS[offer.status as Exclude<TradeOfferStatus, "open">]}
					</span>
				)}
			</div>
			{offer.message ? (
				<blockquote className="tp-slip__note">{offer.message}</blockquote>
			) : null}
			<div className="tp-slip__sides">
				<div className="tp-side tp-side--red">
					<span className="rn-tag rn-tag--red">You give</span>
					<StackRow
						empty="Nothing"
						snapshot={snapshot}
						stacks={offer.yourItems}
					/>
				</div>
				<div className="tp-side tp-side--blu">
					<span className="rn-tag tp-tag--blu">You get</span>
					<StackRow
						empty="Nothing"
						snapshot={snapshot}
						stacks={offer.theirItems}
					/>
				</div>
			</div>
			{open && offer.incoming && gift && !asking ? (
				<p className="td-warn" role="note">
					You get nothing back in this trade.
				</p>
			) : null}
			{waits ? (
				<p className="tp-slip__wait" data-testid="offer-waits" role="note">
					Large and one-sided trades wait a while.{" "}
					{offer.incoming ? "You" : offer.partner.displayName} can accept this
					one {timeAway(waits, now)}.
				</p>
			) : null}
			{open && asking ? (
				<div className="tp-slip__sure" role="alert">
					<p>
						You give {countLine(offer.yourItems)} and get{" "}
						{countLine(offer.theirItems)}. A trade cannot be undone.
					</p>
					<button
						className="rn-btn rn-btn--sm"
						disabled={busy}
						onClick={() => onAsk(false)}
						type="button"
					>
						Back
					</button>
					<button
						className="rn-btn rn-btn--sm rn-btn--gold"
						data-sound="none"
						data-testid="offer-accept-sure"
						disabled={busy}
						onClick={() => onAnswer("accept")}
						type="button"
					>
						Yes, trade
					</button>
				</div>
			) : null}
			{open && !asking && offer.incoming ? (
				<footer>
					<button
						className="rn-btn rn-btn--sm"
						data-sound="item-paper"
						disabled={busy}
						onClick={() => onAnswer("decline")}
						type="button"
					>
						Decline
					</button>
					<button
						className="rn-btn rn-btn--sm"
						disabled={busy || blocked}
						onClick={onCounter}
						type="button"
					>
						Counter
					</button>
					<button
						className="rn-btn rn-btn--sm rn-btn--go"
						data-testid="offer-accept"
						disabled={busy || blocked || waits !== null}
						onClick={() => onAsk(true)}
						type="button"
					>
						Accept
					</button>
				</footer>
			) : null}
			{open && !offer.incoming ? (
				<footer>
					<span>Waiting for {offer.partner.displayName}</span>
					<button
						className="rn-btn rn-btn--sm"
						data-sound="item-paper"
						disabled={busy}
						onClick={() => onAnswer("cancel")}
						type="button"
					>
						Cancel offer
					</button>
				</footer>
			) : null}
			{offer.incoming ? (
				<button className="tp-report" onClick={onReport} type="button">
					Report or block
				</button>
			) : null}
		</li>
	);
}

/** The three boxes of trade offers, one open at a time. */
export function OfferBoxes({
	asking,
	blocked,
	box,
	boxes,
	busy,
	historyCut,
	now,
	onAnswer,
	onAsk,
	onBox,
	onCounter,
	onReport,
	snapshot,
}: {
	/** The offer whose Accept was pressed once. */
	asking: string | null;
	blocked: boolean;
	box: OfferBox;
	boxes: readonly OfferBoxEntry[];
	/** The offer, merc or invite a call is out for. */
	busy: string | null;
	/** More offers closed than History shows. */
	historyCut: boolean;
	now: number;
	onAnswer: (offer: TradeOffer, action: OfferAnswer) => void;
	onAsk: (offerId: string | null) => void;
	onBox: (box: OfferBox) => void;
	onCounter: (offer: TradeOffer) => void;
	onReport: (offer: TradeOffer) => void;
	snapshot: PortalSnapshot;
}) {
	const open = (id: OfferBox) => {
		onBox(id);
		onAsk(null);
	};
	const slide = useTabSlide<OfferBox>({
		ids: boxes.map((entry) => entry.id),
		onPick: open,
		value: box,
	});
	return (
		<div className="tp-offers">
			<h2 className="rn-rule">Trade offers</h2>
			<div
				aria-label="Trade offers"
				className="rn-picks"
				ref={slide.row}
				role="tablist"
			>
				{boxes.map((entry) => (
					<button
						aria-selected={entry.id === slide.open}
						className={entry.id === slide.open ? "is-on" : ""}
						data-testid={`offers-${entry.id}`}
						key={entry.id}
						onClick={() => open(entry.id)}
						role="tab"
						type="button"
					>
						{entry.label}
						{entry.id === "history" ? null : <i>{entry.offers.length}</i>}
					</button>
				))}
			</div>
			{boxes
				.filter((entry) => slide.shown.includes(entry.id))
				.map((entry) => (
					<div
						className="rn-slide-page"
						key={entry.id}
						{...slide.pane(entry.id)}
					>
						{entry.offers.length > 0 ? (
							<ul className="tp-slips">
								{entry.offers.map((offer) => (
									<OfferSlip
										asking={asking === offer.id}
										blocked={blocked}
										busy={busy === offer.id}
										key={offer.id}
										now={now}
										offer={offer}
										onAnswer={(action) => onAnswer(offer, action)}
										onAsk={(next) => onAsk(next ? offer.id : null)}
										onCounter={() => onCounter(offer)}
										onReport={() => onReport(offer)}
										snapshot={snapshot}
									/>
								))}
							</ul>
						) : (
							<div className="rn-empty">
								<strong>Nothing here</strong>
							</div>
						)}
						{historyCut && entry.id === "history" ? (
							<p className="tp-find__key" data-testid="history-cut">
								Only the last {entry.offers.length} closed offers are here.
							</p>
						) : null}
					</div>
				))}
		</div>
	);
}
