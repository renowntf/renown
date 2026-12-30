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
	TradePlayer,
} from "@renown/game-data";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { scrollScreenTop } from "../shell/scroll";
import { siteNow } from "../site-clock";
import { playSound } from "../sound";
import { notificationActions } from "../use-notifications";
import {
	answerTradeOffer,
	leaveLiveTrade,
	startLiveTrade,
	type TradeBoardState,
} from "../use-trades";
import { type DeskYou, LiveDesk, OfferDesk } from "./trade-desk";
import { problemOf } from "./trade-desk-rules";
import { TradeFinder } from "./trading-finder";
import {
	useAskedCounter,
	useCopyLink,
	useTradeLink,
	useTradePartners,
} from "./trading-hooks";
import {
	acceptOutcome,
	type Desk,
	doneWith,
	type OfferBox,
	offerBoxes,
	TRADE_PARAM,
} from "./trading-model";
import { type OfferAnswer, OfferBoxes } from "./trading-offers";
import {
	LinkStub,
	PostLoading,
	PostSignedOut,
	TopLine,
	TradeStrips,
} from "./trading-parts";
import {
	type ReportTarget,
	TradeChoicesSheet,
	TradeReportSheet,
} from "./trading-sheets";
import { useNow } from "./use-now";

/** The offers count down in minutes: the clock moves every half minute. */
const OFFER_CLOCK_MS = 30_000;

/** The address of the trading post inside Items: /items#trade. */
export const TRADE_HASH = "#trade";

export function TradingPost({
	authenticated,
	onTraded,
	snapshot,
	trades,
	you,
}: {
	authenticated: boolean;
	/** A swap is made: the backpack and the purse are read again. */
	onTraded: () => void;
	snapshot: PortalSnapshot;
	trades: TradeBoardState;
	you: DeskYou;
}) {
	const { board, refresh, status } = trades;
	const [desk, setDesk] = useState<Desk | null>(null);
	const [box, setBox] = useState<OfferBox>("incoming");
	const [query, setQuery] = useState("");
	const [asking, setAsking] = useState<string | null>(null);
	const [busy, setBusy] = useState<string | null>(null);
	const [report, setReport] = useState<ReportTarget | null>(null);
	const [choosing, setChoosing] = useState(false);
	const now = useNow(OFFER_CLOCK_MS);
	const { copied, copy } = useCopyLink();
	const ready = status === "ready" && board !== null;
	const blocked = Boolean(board?.blockedReason);
	const { partners, problem, retry } = useTradePartners(
		query,
		ready && desk === null
	);
	// The question on screen when an answer comes back, which may be a later one
	// than when it was asked for.
	const question = useRef(asking);
	useEffect(() => {
		question.current = asking;
	}, [asking]);
	useTradeLink(ready, board?.playerId ?? null, setDesk);

	/** The invite is answered: its card does not stay over the counter. */
	function goToCounter(tradeId: string) {
		notificationActions.endInvites([tradeId]);
		setDesk({ kind: "live", tradeId });
	}
	useAskedCounter(ready, goToCounter);

	if (!authenticated) {
		return <PostSignedOut />;
	}
	if (!(ready && board)) {
		return <PostLoading failed={status === "error"} onRetry={refresh} />;
	}

	function closeDesk() {
		setDesk(null);
		refresh();
		scrollScreenTop();
	}

	const reportSheet = report ? (
		<TradeReportSheet
			onBlocked={refresh}
			onClose={() => setReport(null)}
			target={report}
		/>
	) : null;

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
		const { tradeId } = desk;
		return (
			<>
				<LiveDesk
					board={board}
					key={tradeId}
					onClose={closeDesk}
					onOfferInstead={(partner, start) =>
						setDesk({ counter: null, kind: "offer", partner, start })
					}
					onReport={(partner) => setReport({ partner, tradeId })}
					onTraded={() => {
						onTraded();
						refresh();
					}}
					snapshot={snapshot}
					tradeId={tradeId}
					you={you}
				/>
				{reportSheet}
			</>
		);
	}

	const link = `${window.location.origin}/items?${TRADE_PARAM}=${encodeURIComponent(board.playerId)}${TRADE_HASH}`;

	async function answer(offer: TradeOffer, action: OfferAnswer) {
		setBusy(offer.id);
		try {
			const answered = await answerTradeOffer(offer, action);
			if (action === "accept") {
				const { traded, words } = acceptOutcome(offer, answered, siteNow());
				if (traded) {
					onTraded();
					playSound("bought");
					toast.success(words);
					// Not away from the question of another offer.
					if (doneWith(offer.id)(question.current) === null) {
						setBox("history");
					}
				} else {
					// Its wait has begun: the slip stays where it is and says so.
					playSound("item-paper");
					toast.info(words);
				}
			} else {
				toast.success(
					action === "cancel" ? "Offer cancelled" : "Offer declined"
				);
			}
		} catch (error) {
			playSound("error");
			toast.error(problemOf(error));
		}
		setAsking(doneWith(offer.id));
		setBusy(doneWith(offer.id));
		refresh();
	}

	async function goLive(partner: TradePlayer) {
		setBusy(partner.id);
		try {
			const trade = await startLiveTrade(partner.id);
			if (trade) {
				playSound("panel-open");
				goToCounter(trade.id);
			}
		} catch (error) {
			playSound("error");
			toast.error(problemOf(error));
		}
		setBusy(doneWith(partner.id));
	}

	async function turnDown(invite: LiveTradeInvite) {
		setBusy(invite.id);
		notificationActions.endInvites([invite.id]);
		await leaveLiveTrade(invite.id).catch(() => undefined);
		setBusy(doneWith(invite.id));
		refresh();
	}

	return (
		<section className="tp" data-testid="trading-post">
			<TopLine>
				<LinkStub copied={copied} link={link} onCopy={() => copy(link)} />
			</TopLine>

			<TradeStrips
				blocked={blocked}
				blockedReason={board.blockedReason}
				busy={busy}
				invites={board.invites}
				liveId={board.liveId}
				onGoLive={goToCounter}
				onReport={({ id, partner }) => setReport({ partner, tradeId: id })}
				onTurnDown={turnDown}
			/>

			<div className="tp-body">
				<OfferBoxes
					asking={asking}
					blocked={blocked}
					box={box}
					boxes={offerBoxes(board.offers)}
					busy={busy}
					historyCut={board.historyCut}
					now={now}
					onAnswer={answer}
					onAsk={setAsking}
					onBox={setBox}
					onCounter={(offer) =>
						setDesk({ counter: offer, kind: "offer", partner: offer.partner })
					}
					onReport={({ id, partner }) => setReport({ partner, tradeId: id })}
					snapshot={snapshot}
				/>
				<TradeFinder
					blocked={blocked}
					busy={busy}
					onChoices={() => setChoosing(true)}
					onLive={goLive}
					onOffer={(partner) =>
						setDesk({ counter: null, kind: "offer", partner })
					}
					onQuery={setQuery}
					onRetry={retry}
					partners={partners}
					problem={problem}
					query={query}
				/>
			</div>
			{choosing ? (
				<TradeChoicesSheet
					board={board}
					onChanged={refresh}
					onClose={() => setChoosing(false)}
				/>
			) : null}
			{reportSheet}
		</section>
	);
}
