"use client";

// The Mann Co. Trading Post, on the Items page next to the backpack and the
// Collector's Book. Two ways to trade, as on Steam:
//
//   trade offer   a slip you fill in and send; the other merc answers when
//                 they are next on Renown (accept, decline, counter)
//   live trade    both mercs at the counter at the same time
//
// This screen lists the offers and the mercs to trade with. The counter
// itself is trade-desk.tsx.

import type {
	LiveTradeInvite,
	PortalSnapshot,
	TradeOffer,
	TradeOfferStatus,
	TradePartner,
	TradePartnerSource,
	TradePlayer,
	TradeStack,
	TradeTokens,
} from "@renown/game-data";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { playSound } from "../sound";
import {
	answerTradeOffer,
	findTradePartners,
	leaveLiveTrade,
	loadTradeInventory,
	startLiveTrade,
	type TradeBoardState,
	TradeError,
} from "../use-trades";
import { type DeskYou, LiveDesk, OfferDesk } from "./trade-desk";
import { countLine, Face, StackRow, timeAway } from "./trade-parts";

/** The address of the trading post inside Items: /items#trade. */
export const TRADE_HASH = "#trade";
/** A trade link: /items?trade=<player id>#trade opens an offer to them. */
const TRADE_PARAM = "trade";

type OfferBox = "history" | "incoming" | "sent";

type Desk =
	| {
			counter: TradeOffer | null;
			kind: "offer";
			partner: TradePlayer;
			start?: readonly TradeStack[];
	  }
	| { kind: "live"; tradeId: string };

const SOURCE_NAMES: Readonly<Record<TradePartnerSource, string>> = {
	friend: "Steam friend",
	search: "Found by name",
	squad: "Recent squadmate",
};

const STAMPS: Readonly<Record<Exclude<TradeOfferStatus, "open">, string>> = {
	accepted: "Accepted",
	cancelled: "Cancelled",
	countered: "Countered",
	declined: "Declined",
	expired: "Expired",
	failed: "Fell through",
};

const HOW: readonly { text: string; title: string }[] = [
	{
		text: "A Steam friend, a squadmate from a recent run, or anyone by name or by their trade link.",
		title: "Pick a merc",
	},
	{
		text: "Send an offer they answer later, or meet at the counter and trade live.",
		title: "Fill both sides",
	},
	{
		text: "Nothing moves until both mercs say yes. Tokens trade. Medals, spells and titles stay yours.",
		title: "Both agree",
	},
];

function How() {
	return (
		<ol className="tp-how">
			{HOW.map((step, index) => (
				<li className="rn-stub" key={step.title}>
					<b>{index + 1}</b>
					<strong>{step.title}</strong>
					<span>{step.text}</span>
				</li>
			))}
		</ol>
	);
}

function problemOf(error: unknown): string {
	return error instanceof TradeError
		? error.message
		: "No connection to the trading post.";
}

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
	snapshot,
}: {
	/** Accept was pressed once: the slip asks to be sure. */
	asking: boolean;
	blocked: boolean;
	busy: boolean;
	now: number;
	offer: TradeOffer;
	onAnswer: (action: "accept" | "cancel" | "decline") => void;
	onAsk: (asking: boolean) => void;
	onCounter: () => void;
	snapshot: PortalSnapshot;
}) {
	const open = offer.status === "open";
	const gift = offer.theirItems.length === 0;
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
					Sent {timeAway(offer.createdAt, now)}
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
						disabled={busy || blocked}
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
		</li>
	);
}

export function TradingPost({
	authenticated,
	onTokens,
	snapshot,
	trades,
	you,
}: {
	authenticated: boolean;
	/** Your tokens after a swap, so the backpack is right at once. */
	onTokens: (tokens: TradeTokens) => void;
	snapshot: PortalSnapshot;
	trades: TradeBoardState;
	you: DeskYou;
}) {
	const { board, refresh, status } = trades;
	const [desk, setDesk] = useState<Desk | null>(null);
	const [box, setBox] = useState<OfferBox>("incoming");
	const [query, setQuery] = useState("");
	const [partners, setPartners] = useState<readonly TradePartner[] | null>(
		null
	);
	const [asking, setAsking] = useState<string | null>(null);
	const [busy, setBusy] = useState<string | null>(null);
	const [now, setNow] = useState(() => Date.now());
	const [copied, setCopied] = useState(false);
	const ready = status === "ready" && board !== null;
	const blocked = Boolean(board?.blockedReason);

	useEffect(() => {
		const timer = window.setInterval(() => setNow(Date.now()), 30_000);
		return () => window.clearInterval(timer);
	}, []);

	// The mercs to trade with: friends and squadmates, or whoever the name finds.
	useEffect(() => {
		if (!ready) {
			return;
		}
		const controller = new AbortController();
		const timer = window.setTimeout(
			() => {
				findTradePartners(query.trim(), controller.signal)
					.then(setPartners)
					.catch((error: unknown) => {
						if (!(error instanceof Error && error.name === "AbortError")) {
							setPartners([]);
						}
					});
			},
			query ? 250 : 0
		);
		return () => {
			controller.abort();
			window.clearTimeout(timer);
		};
	}, [query, ready]);

	// A trade link opens an offer to its owner.
	const linkTaken = useRef(false);
	const ownId = board?.playerId ?? null;
	useEffect(() => {
		if (!(ready && ownId) || linkTaken.current) {
			return;
		}
		linkTaken.current = true;
		const params = new URLSearchParams(window.location.search);
		const target = params.get(TRADE_PARAM);
		if (!target || target === ownId) {
			return;
		}
		loadTradeInventory(target)
			.then(({ player }) => {
				if (player) {
					setDesk({ counter: null, kind: "offer", partner: player });
				} else {
					toast.error("That trade link leads to no merc.");
				}
			})
			.catch(() => toast.error("That trade link leads to no merc."));
	}, [ready, ownId]);

	if (!authenticated) {
		return (
			<section className="tp" data-testid="trading-post">
				<TopLine />
				<How />
			</section>
		);
	}
	if (status === "closed") {
		return (
			<section className="tp" data-testid="trading-post">
				<TopLine />
				<div className="rn-empty tp-closed">
					<span className="rn-stamp">Opens later in Season 0</span>
					<strong>The counter is still being built</strong>
					<small>
						When it opens you can swap tokens with any other merc, by offer or
						live.
					</small>
				</div>
				<How />
			</section>
		);
	}
	if (!(ready && board)) {
		return (
			<section className="tp" data-testid="trading-post">
				<TopLine />
				<div aria-live="polite" className="rn-empty" role="status">
					<strong>
						{status === "error"
							? "The trading post did not answer"
							: "Opening the trading post"}
					</strong>
					{status === "error" ? (
						<button
							className="rn-btn rn-btn--sm"
							onClick={refresh}
							type="button"
						>
							Try again
						</button>
					) : null}
				</div>
			</section>
		);
	}

	function closeDesk() {
		setDesk(null);
		refresh();
		window.scrollTo({ top: 0 });
	}

	if (desk?.kind === "offer") {
		return (
			<OfferDesk
				board={board}
				counter={desk.counter}
				key={`${desk.partner.id}:${desk.counter?.id ?? "new"}`}
				onClose={closeDesk}
				onSent={() => {
					setBox("sent");
					closeDesk();
				}}
				partner={desk.partner}
				snapshot={snapshot}
				start={desk.start}
				you={you}
			/>
		);
	}
	if (desk?.kind === "live") {
		return (
			<LiveDesk
				board={board}
				key={desk.tradeId}
				onClose={closeDesk}
				onOfferInstead={(partner, start) =>
					setDesk({ counter: null, kind: "offer", partner, start })
				}
				onTokens={(tokens) => {
					onTokens(tokens);
					refresh();
				}}
				snapshot={snapshot}
				tradeId={desk.tradeId}
				you={you}
			/>
		);
	}

	const incoming = board.offers.filter(
		(offer) => offer.status === "open" && offer.incoming
	);
	const sent = board.offers.filter(
		(offer) => offer.status === "open" && !offer.incoming
	);
	const history = board.offers.filter((offer) => offer.status !== "open");
	const boxes: readonly {
		id: OfferBox;
		label: string;
		none: string;
		offers: readonly TradeOffer[];
	}[] = [
		{
			id: "incoming",
			label: "Incoming",
			none: "No merc has sent you an offer.",
			offers: incoming,
		},
		{
			id: "sent",
			label: "Sent",
			none: "You have no offer out. Pick a merc to start one.",
			offers: sent,
		},
		{
			id: "history",
			label: "History",
			none: "Finished trades of the last 30 days show up here.",
			offers: history,
		},
	];
	const shown = boxes.find((entry) => entry.id === box) ?? boxes[0];
	const link = `${window.location.origin}/items?${TRADE_PARAM}=${encodeURIComponent(board.playerId)}${TRADE_HASH}`;

	async function answer(
		offer: TradeOffer,
		action: "accept" | "cancel" | "decline"
	) {
		setBusy(offer.id);
		try {
			const result = await answerTradeOffer(offer.id, action);
			if (action === "accept") {
				if (result.tokens) {
					onTokens(result.tokens);
				}
				playSound("bought");
				toast.success(
					`Trade complete. ${countLine(offer.theirItems)} from ${offer.partner.displayName} went into your backpack.`
				);
				setBox("history");
			} else {
				toast.success(
					action === "cancel" ? "Offer cancelled" : "Offer declined"
				);
			}
		} catch (error) {
			playSound("error");
			toast.error(problemOf(error));
		}
		setAsking(null);
		setBusy(null);
		refresh();
	}

	async function goLive(partner: TradePlayer) {
		setBusy(partner.id);
		try {
			const trade = await startLiveTrade(partner.id);
			if (trade) {
				playSound("panel-open");
				setDesk({ kind: "live", tradeId: trade.id });
			}
		} catch (error) {
			playSound("error");
			toast.error(problemOf(error));
		}
		setBusy(null);
	}

	async function turnDown(invite: LiveTradeInvite) {
		setBusy(invite.id);
		await leaveLiveTrade(invite.id).catch(() => undefined);
		setBusy(null);
		refresh();
	}

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(link);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 2400);
		} catch {
			toast.error("Could not copy. Select the link and copy it by hand.");
		}
	}

	return (
		<section className="tp" data-testid="trading-post">
			<TopLine>
				<div className="rn-stub tp-link">
					<span>Your trade link</span>
					<b>{link.replace(/^https?:\/\//, "")}</b>
					<button
						className="rn-btn rn-btn--sm"
						data-sound="item-paper"
						onClick={copyLink}
						type="button"
					>
						{copied ? "Copied" : "Copy"}
					</button>
				</div>
			</TopLine>

			{board.blockedReason ? (
				<p className="tp-strip tp-strip--red" role="status">
					<strong>You cannot trade yet</strong>
					<span>{board.blockedReason}</span>
				</p>
			) : null}

			{board.invites.map((invite) => (
				<div
					className="tp-strip tp-strip--blu"
					data-testid="trade-invite"
					key={invite.id}
					role="status"
				>
					<Face player={invite.partner} team="blu" />
					<p>
						<strong>{invite.partner.displayName} wants to trade live</strong>
						<span>They are at the counter now.</span>
					</p>
					<button
						className="rn-btn rn-btn--sm"
						disabled={busy === invite.id}
						onClick={() => turnDown(invite)}
						type="button"
					>
						Not now
					</button>
					<button
						className="rn-btn rn-btn--sm rn-btn--go"
						data-sound="panel-open"
						disabled={blocked}
						onClick={() => setDesk({ kind: "live", tradeId: invite.id })}
						type="button"
					>
						Go to the counter
					</button>
				</div>
			))}

			{board.liveId ? (
				<div className="tp-strip tp-strip--blu" role="status">
					<p>
						<strong>You have a live trade open</strong>
						<span>The other merc is still at the counter.</span>
					</p>
					<button
						className="rn-btn rn-btn--sm rn-btn--go"
						data-sound="panel-open"
						onClick={() =>
							setDesk({ kind: "live", tradeId: board.liveId ?? "" })
						}
						type="button"
					>
						Back to the counter
					</button>
				</div>
			) : null}

			<div className="tp-body">
				<div className="tp-offers">
					<h2 className="rn-rule">Trade offers</h2>
					<div aria-label="Trade offers" className="rn-picks" role="tablist">
						{boxes.map((entry) => (
							<button
								aria-selected={entry.id === box}
								className={entry.id === box ? "is-on" : ""}
								data-testid={`offers-${entry.id}`}
								key={entry.id}
								onClick={() => {
									setBox(entry.id);
									setAsking(null);
								}}
								role="tab"
								type="button"
							>
								{entry.label}
								{entry.id === "history" ? null : <i>{entry.offers.length}</i>}
							</button>
						))}
					</div>
					{shown && shown.offers.length > 0 ? (
						<ul className="tp-slips">
							{shown.offers.map((offer) => (
								<OfferSlip
									asking={asking === offer.id}
									blocked={blocked}
									busy={busy === offer.id}
									key={offer.id}
									now={now}
									offer={offer}
									onAnswer={(action) => answer(offer, action)}
									onAsk={(next) => setAsking(next ? offer.id : null)}
									onCounter={() =>
										setDesk({
											counter: offer,
											kind: "offer",
											partner: offer.partner,
										})
									}
									snapshot={snapshot}
								/>
							))}
						</ul>
					) : (
						<div className="rn-empty">
							<strong>Nothing here</strong>
							<small>{shown?.none}</small>
						</div>
					)}
				</div>

				<aside aria-label="Start a trade" className="tp-find">
					<h2 className="rn-rule">Start a trade</h2>
					<input
						aria-label="Search mercs by name"
						autoComplete="off"
						className="rn-input"
						name="trade-search"
						onChange={(event) => setQuery(event.target.value)}
						placeholder="Search mercs by name"
						type="search"
						value={query}
					/>
					{partners === null ? (
						<div className="rn-empty">
							<strong>Looking for mercs</strong>
						</div>
					) : null}
					{partners?.length === 0 ? (
						<div className="rn-empty">
							<strong>{query ? "No merc by that name" : "Nobody yet"}</strong>
							<small>
								{query
									? "Check the spelling, or ask them for their trade link."
									: "Steam friends who play Renown and mercs from your last runs are listed here."}
							</small>
						</div>
					) : null}
					{partners && partners.length > 0 ? (
						<ul className="tp-mercs">
							{partners.map((partner) => (
								<li className="tp-merc" key={partner.id}>
									<Face player={partner} team="blu" />
									<p>
										<b>{partner.displayName}</b>
										<small>
											{SOURCE_NAMES[partner.source]}
											{partner.seasonLevel === null
												? ""
												: ` · Lv ${partner.seasonLevel}`}
										</small>
									</p>
									<button
										className="rn-btn rn-btn--sm"
										data-sound="panel-open"
										data-testid="partner-offer"
										disabled={blocked}
										onClick={() =>
											setDesk({ counter: null, kind: "offer", partner })
										}
										type="button"
									>
										Offer
									</button>
									<button
										className="rn-btn rn-btn--sm rn-btn--go"
										data-sound="none"
										data-testid="partner-live"
										disabled={blocked || !partner.online || busy === partner.id}
										onClick={() => goLive(partner)}
										title={
											partner.online
												? "Trade at the counter right now"
												: "Not online. Send an offer instead."
										}
										type="button"
									>
										Live
									</button>
								</li>
							))}
						</ul>
					) : null}
					<p className="tp-find__key">
						<i className="is-on" /> Online: you can trade live.
					</p>
				</aside>
			</div>
		</section>
	);
}

function TopLine({ children }: { children?: ReactNode }) {
	return (
		<div className="tp-top">
			<div>
				<p className="rn-eyebrow">Mann Co. Trading Post</p>
				<h2>Swap tokens with other mercs</h2>
				<p className="rn-lede">
					Send a trade offer that waits for an answer, or meet at the counter
					and trade live. Nothing is bought or sold here: it is item for item.
				</p>
			</div>
			{children}
		</div>
	);
}
