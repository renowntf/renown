"use client";

// The trade counter: your backpack on the left, the two sides of the trade on
// the right. RED is always your side, BLU the other merc's. The same counter
// writes a trade offer (you fill both sides and send it) and runs a live
// trade (each merc fills their own side, both ready up, both confirm).

import type {
	PortalSnapshot,
	TradeBoard,
	TradeOffer,
	TradePlayer,
	TradeStack,
} from "@renown/game-data";
import { TRADE_BARS_ID } from "@renown/game-data";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { siteNow } from "../site-clock";
import { playSound } from "../sound";
import { sendTradeOffer } from "../use-trades";
import { useSlotTip } from "./slot-tip";
import { Chat } from "./trade-desk-chat";
import { useLiveDesk, usePartnerBackpack } from "./trade-desk-hooks";
import { LiveActions } from "./trade-desk-live-act";
import {
	OfferSend,
	OfferShelf,
	type OfferShelfSide,
} from "./trade-desk-offer-parts";
import {
	DeskHead,
	DeskTip,
	Shelf,
	ShelfHint,
	SwapCoin,
	Tray,
} from "./trade-desk-parts";
import {
	counterLine,
	hasRoom,
	heldOf,
	liveStep,
	MANY,
	problemOf,
	takenBack,
	trayState,
} from "./trade-desk-rules";
import { CounterWait } from "./trade-desk-wait";
import { addToSide, setOnSide, takeFromSide, timeAway } from "./trade-parts";

/** Leaving waits this long for the API, then the counter closes anyway. */
const LEAVE_WAIT_MS = 3000;

/** The signed-in merc, as the counter shows them. */
export interface DeskYou {
	image: string | null;
	name: string;
}

// ---------- A trade offer ----------

export function OfferDesk({
	board,
	counter,
	onClose,
	onSent,
	partner,
	snapshot,
	start,
	you,
}: {
	board: TradeBoard;
	/** The offer this one answers. Its sides are laid out to start with. */
	counter: TradeOffer | null;
	onClose: () => void;
	onSent: () => void;
	partner: TradePlayer;
	snapshot: PortalSnapshot;
	/** Items already on your side, carried over from a live trade. */
	start?: readonly TradeStack[];
	you: DeskYou;
}) {
	const tips = useSlotTip();
	const [give, setGive] = useState<readonly TradeStack[]>(
		counter?.yourItems ?? start ?? []
	);
	const [get, setGet] = useState<readonly TradeStack[]>(
		counter?.theirItems ?? []
	);
	const [shelf, setShelf] = useState<OfferShelfSide>("yours");
	const theirs = usePartnerBackpack(partner.id, counter?.id);
	const [message, setMessage] = useState("");
	const [sending, setSending] = useState(false);
	// One key for one set of contents: a second try after a lost answer is the
	// same offer, and a changed one is a new one.
	const sent = useRef({ contents: "", key: "" });

	function pickYours(itemId: string, many: boolean) {
		if (hasRoom(give, itemId)) {
			setGive(
				addToSide(
					give,
					itemId,
					many ? MANY : 1,
					heldOf(board.inventory, itemId)
				)
			);
		}
	}
	function pickTheirs(itemId: string, many: boolean) {
		if (hasRoom(get, itemId)) {
			setGet(
				addToSide(
					get,
					itemId,
					many ? MANY : 1,
					heldOf(theirs?.items ?? null, itemId)
				)
			);
		}
	}
	function setBars(bars: number) {
		const [side, setSide] =
			shelf === "yours" ? ([give, setGive] as const) : ([get, setGet] as const);
		if (hasRoom(side, TRADE_BARS_ID)) {
			setSide(setOnSide(side, TRADE_BARS_ID, bars));
		}
	}
	async function send() {
		setSending(true);
		const draft = {
			counterOf: counter?.id ?? null,
			get,
			give,
			message: message.trim(),
			to: partner.id,
		};
		const contents = JSON.stringify(draft);
		if (sent.current.contents !== contents) {
			sent.current = { contents, key: crypto.randomUUID() };
		}
		try {
			const offer = await sendTradeOffer({ ...draft, key: sent.current.key });
			playSound("item-paper");
			toast.success(
				offer?.waitsUntil
					? `Offer sent. ${partner.displayName} can accept it ${timeAway(offer.waitsUntil, siteNow())}.`
					: `Offer sent to ${partner.displayName}`
			);
			onSent();
		} catch (error) {
			playSound("error");
			toast.error(problemOf(error));
			setSending(false);
		}
	}

	return (
		<section className="td" data-mode="offer" data-testid="trade-desk">
			<DeskHead
				backLabel="Back"
				eyebrow={counter ? "Counter offer" : "New trade offer"}
				onBack={onClose}
				title={`To ${partner.displayName}`}
			>
				<p className="td-head__note">The offer stays open for 14 days.</p>
			</DeskHead>

			<div className="td-body">
				<OfferShelf
					get={get}
					give={give}
					inventory={board.inventory}
					onBars={setBars}
					onPickTheirs={pickTheirs}
					onPickYours={pickYours}
					onShelf={setShelf}
					partnerName={partner.displayName}
					shelf={shelf}
					snapshot={snapshot}
					theirs={theirs}
					tips={tips}
				/>

				<div className="td-counter">
					<div className="td-sides">
						<Tray
							face={{ avatarUrl: you.image, displayName: you.name }}
							heading="You give"
							onPick={(itemId, many) =>
								setGive(takeFromSide(give, itemId, takenBack(itemId, many)))
							}
							snapshot={snapshot}
							stacks={give}
							state="plain"
							team="red"
							tips={tips}
							who={you.name}
						/>
						<SwapCoin />
						<Tray
							face={partner}
							heading="You get"
							onPick={(itemId, many) =>
								setGet(takeFromSide(get, itemId, takenBack(itemId, many)))
							}
							snapshot={snapshot}
							stacks={get}
							state="plain"
							team="blu"
							tips={tips}
							who={partner.displayName}
						/>
					</div>

					<OfferSend
						get={get}
						give={give}
						message={message}
						onMessage={setMessage}
						onSend={send}
						partnerName={partner.displayName}
						sending={sending}
					/>
				</div>
			</div>
			<DeskTip snapshot={snapshot} tips={tips} />
		</section>
	);
}

// ---------- A live trade ----------

export function LiveDesk({
	board,
	onClose,
	onOfferInstead,
	onReport,
	onTraded,
	snapshot,
	tradeId,
	you,
}: {
	board: TradeBoard;
	onClose: () => void;
	/** The live trade fell through: write the same thing as an offer. */
	onOfferInstead: (partner: TradePlayer, give: readonly TradeStack[]) => void;
	/** Opens the sheet to report or block the other merc. */
	onReport: (partner: TradePlayer) => void;
	/** The swap is made: your backpack is another one now. */
	onTraded: () => void;
	snapshot: PortalSnapshot;
	tradeId: string;
	you: DeskYou;
}) {
	const tips = useSlotTip();
	const {
		act,
		busy,
		locked,
		lost,
		pending,
		press,
		problem,
		setPending,
		trade,
	} = useLiveDesk(tradeId, onTraded);

	if (!trade) {
		return <CounterWait lost={lost} onBack={onClose} problem={problem} />;
	}

	const partner = trade.partner;
	const mine = pending ?? trade.you.items;
	const over = trade.closedAt !== null;
	const bare = mine.length + trade.them.items.length === 0;
	const { line, step } = liveStep(trade, locked, bare);

	function place(next: readonly TradeStack[]) {
		if (!over && next !== mine) {
			setPending(next);
		}
	}
	async function leave() {
		if (!over) {
			// Without an answer the merc still gets away from the counter.
			await Promise.race([
				act({ kind: "leave" }),
				new Promise((resolve) => window.setTimeout(resolve, LEAVE_WAIT_MS)),
			]);
		}
		onClose();
	}

	return (
		<section
			className="td"
			data-mode="live"
			data-status={trade.status}
			data-testid="trade-desk"
		>
			<DeskHead
				backLabel={over ? "Back" : "Leave the counter"}
				eyebrow="Live trade"
				onBack={leave}
				title={`With ${partner.displayName}`}
			/>

			<div className="td-body">
				<div className="rn-panel td-shelf">
					<h3>Your backpack</h3>
					<Shelf
						held={board.inventory}
						label="Put down"
						onBars={
							over
								? undefined
								: (bars) => {
										if (hasRoom(mine, TRADE_BARS_ID)) {
											place(setOnSide(mine, TRADE_BARS_ID, bars));
										}
									}
						}
						onPick={(itemId, many) => {
							if (hasRoom(mine, itemId)) {
								place(
									addToSide(
										mine,
										itemId,
										many ? MANY : 1,
										heldOf(board.inventory, itemId)
									)
								);
							}
						}}
						// Once the trade has closed the backpack is already the new one,
						// so the tray must not be taken off it a second time.
						placed={over ? [] : mine}
						snapshot={snapshot}
						tips={tips}
					/>
					<ShelfHint />
				</div>

				<div className="td-counter">
					<div className="td-sides">
						<Tray
							face={{ avatarUrl: you.image, displayName: you.name }}
							heading="Your side"
							onPick={
								over
									? undefined
									: (itemId, many) =>
											place(takeFromSide(mine, itemId, takenBack(itemId, many)))
							}
							snapshot={snapshot}
							stacks={mine}
							state={trayState(trade.you, trade.status)}
							team="red"
							tips={tips}
							who={you.name}
						/>
						<SwapCoin />
						<Tray
							changed={locked}
							face={partner}
							heading="Their side"
							snapshot={snapshot}
							stacks={trade.them.items}
							state={trayState(trade.them, trade.status)}
							team="blu"
							tips={tips}
							who={partner.displayName}
						/>
						{trade.status === "complete" ? (
							<span className="rn-stamp td-done" data-testid="trade-complete">
								Trade complete
							</span>
						) : null}
					</div>

					<LiveActions
						busy={busy}
						line={counterLine({ line, lost, problem, step })}
						mine={mine}
						onClose={onClose}
						onOfferInstead={onOfferInstead}
						onPress={press}
						pending={pending !== null}
						snapshot={snapshot}
						step={step}
						trade={trade}
					/>

					<Chat
						lines={trade.chat}
						onReport={() => onReport(partner)}
						onSend={(text) => act({ kind: "chat", text })}
						open={!over}
						partner={partner.displayName}
						you={you.name}
					/>
				</div>
			</div>
			<DeskTip snapshot={snapshot} tips={tips} />
		</section>
	);
}
