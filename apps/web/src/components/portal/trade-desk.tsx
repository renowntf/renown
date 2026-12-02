"use client";

// The trade counter: your backpack on the left, the two sides of the trade on
// the right. RED is always your side, BLU the other merc's. The same counter
// writes a trade offer (you fill both sides and send it) and runs a live
// trade (each merc fills their own side, both ready up, both confirm).

import type {
	LiveTrade,
	PortalSnapshot,
	TradeBoard,
	TradeOffer,
	TradePlayer,
	TradeStack,
	TradeTokens,
} from "@renown/game-data";
import {
	TRADE_CHAT_MAX,
	TRADE_MAX_STACKS,
	TRADE_MESSAGE_MAX,
	TRADE_READY_LOCK_MS,
} from "@renown/game-data";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";

import { playSound } from "../sound";
import {
	loadTradeInventory,
	sendTradeOffer,
	TradeError,
	useLiveTrade,
} from "../use-trades";
import { tipStyle, useSlotTip } from "./slot-tip";
import {
	addToSide,
	countLine,
	describeTradeItem,
	Face,
	StackRow,
	TradeCell,
	takeFromSide,
} from "./trade-parts";

/** The signed-in merc, as the counter shows them. */
export interface DeskYou {
	image: string | null;
	name: string;
}

type SlotTips = ReturnType<typeof useSlotTip>;

/** Shift-click moves this many at once. */
const MANY = 5;
const SHELF_CELLS = 15;
const TRAY_CELLS = 8;

function blanks(filled: number, least: number, prefix: string): ReactNode[] {
	return Array.from({ length: Math.max(0, least - filled) }, (_, index) => (
		<span
			aria-hidden="true"
			className="bp-cell tr-cell is-empty"
			// biome-ignore lint/suspicious/noArrayIndexKey: fixed order
			key={`${prefix}-${index}`}
		/>
	));
}

/** A backpack to pick from. A cell shows how many are still in it. */
function Shelf({
	empty,
	held,
	label,
	onPick,
	placed,
	snapshot,
	tips,
}: {
	empty: string;
	held: readonly TradeStack[] | null;
	label: string;
	onPick: (itemId: string, many: boolean) => void;
	placed: readonly TradeStack[];
	snapshot: PortalSnapshot;
	tips: SlotTips;
}) {
	if (held === null) {
		return (
			<div className="rn-empty td-shelf__none">
				<strong>Opening the backpack</strong>
			</div>
		);
	}
	if (held.length === 0) {
		return (
			<div className="rn-empty td-shelf__none">
				<strong>Nothing to trade here</strong>
				<small>{empty}</small>
			</div>
		);
	}
	return (
		<div className="td-shelf__grid">
			{held.map((stack) => {
				const left =
					stack.count -
					(placed.find((entry) => entry.itemId === stack.itemId)?.count ?? 0);
				return (
					<TradeCell
						count={left}
						dim={left <= 0}
						key={stack.itemId}
						label={label}
						onPick={onPick}
						snapshot={snapshot}
						stack={stack}
						tip={tips}
					/>
				);
			})}
			{blanks(held.length, SHELF_CELLS, "shelf")}
		</div>
	);
}

type TrayState = "away" | "choosing" | "confirmed" | "plain" | "ready";

const TRAY_STATES: Readonly<Record<TrayState, string>> = {
	away: "Not here yet",
	choosing: "Choosing",
	confirmed: "Confirmed",
	plain: "",
	ready: "Ready",
};

/** One side of the trade. With `onPick` its cells can be taken back. */
function Tray({
	changed = false,
	face,
	heading,
	onPick,
	snapshot,
	stacks,
	state,
	team,
	tips,
	who,
}: {
	/** The other merc just changed this side: it flashes. */
	changed?: boolean;
	face: { avatarUrl: string | null; displayName: string };
	heading: string;
	onPick?: (itemId: string, many: boolean) => void;
	snapshot: PortalSnapshot;
	stacks: readonly TradeStack[];
	state: TrayState;
	team: "blu" | "red";
	tips: SlotTips;
	who: string;
}) {
	return (
		<section
			aria-label={`${heading}: ${countLine(stacks)}`}
			className={`td-tray td-tray--${team} is-${state} ${changed ? "is-changed" : ""}`}
			data-testid={`trade-tray-${team}`}
		>
			<header>
				<Face player={face} team={team} />
				<p>
					<b>{heading}</b>
					<small>{who}</small>
				</p>
				{state === "plain" ? (
					<span className="td-tray__count">{countLine(stacks)}</span>
				) : (
					<span className="td-tray__state">{TRAY_STATES[state]}</span>
				)}
			</header>
			<div className="td-tray__cells">
				{stacks.map((stack) => (
					<TradeCell
						key={stack.itemId}
						label="Take back"
						onPick={onPick}
						snapshot={snapshot}
						stack={stack}
						tip={onPick ? tips : undefined}
					/>
				))}
				{blanks(stacks.length, TRAY_CELLS, team)}
			</div>
		</section>
	);
}

function SwapCoin() {
	return (
		<span className="rn-coin td-swap">
			<svg aria-hidden="true" viewBox="0 0 24 24">
				<path d="M7.5 2 2 8.2h3.6V15h3.8V8.2H13zM16.5 22l5.5-6.2h-3.6V9h-3.8v6.8H11z" />
			</svg>
		</span>
	);
}

/** The info box of the cell the pointer is on. */
function DeskTip({
	snapshot,
	tips,
}: {
	snapshot: PortalSnapshot;
	tips: SlotTips;
}) {
	if (!tips.tip) {
		return null;
	}
	const info = describeTradeItem(tips.tip.id, snapshot);
	return createPortal(
		<div
			className="bp-tip"
			key={tips.tip.id}
			role="tooltip"
			style={{ ...tipStyle(tips.tip), "--quality": info.tone } as never}
		>
			<b>{info.label}</b>
			<span>{info.kind}</span>
			<p>{info.detail}</p>
		</div>,
		document.body
	);
}

function heldOf(held: readonly TradeStack[] | null, itemId: string): number {
	return held?.find((stack) => stack.itemId === itemId)?.count ?? 0;
}

/** Refuses a seventeenth different item, with a word about why. */
function hasRoom(side: readonly TradeStack[], itemId: string): boolean {
	if (
		side.length < TRADE_MAX_STACKS ||
		side.some((stack) => stack.itemId === itemId)
	) {
		return true;
	}
	playSound("locked");
	toast.error(`One side holds ${TRADE_MAX_STACKS} different items at most.`);
	return false;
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
	const [shelf, setShelf] = useState<"theirs" | "yours">("yours");
	const [theirs, setTheirs] = useState<readonly TradeStack[] | null>(null);
	const [message, setMessage] = useState("");
	const [sending, setSending] = useState(false);

	useEffect(() => {
		const controller = new AbortController();
		loadTradeInventory(partner.id, controller.signal)
			.then((answer) => setTheirs(answer.items))
			.catch((error: unknown) => {
				if (!(error instanceof Error && error.name === "AbortError")) {
					setTheirs([]);
				}
			});
		return () => controller.abort();
	}, [partner.id]);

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
			setGet(addToSide(get, itemId, many ? MANY : 1, heldOf(theirs, itemId)));
		}
	}
	async function send() {
		setSending(true);
		try {
			await sendTradeOffer({
				counterOf: counter?.id ?? null,
				get,
				give,
				message: message.trim(),
				to: partner.id,
			});
			playSound("item-paper");
			toast.success(`Offer sent to ${partner.displayName}`);
			onSent();
		} catch (error) {
			playSound("error");
			toast.error(
				error instanceof TradeError
					? error.message
					: "No connection to the trading post."
			);
			setSending(false);
		}
	}

	const empty = give.length + get.length === 0;
	let warning: string | null = null;
	if (give.length > 0 && get.length === 0) {
		warning = `You get nothing back. This is a gift to ${partner.displayName}.`;
	} else if (give.length === 0 && get.length > 0) {
		warning = `You offer nothing for it. ${partner.displayName} may well say no.`;
	}

	return (
		<section className="td" data-mode="offer" data-testid="trade-desk">
			<header className="td-head">
				<button
					className="rn-btn rn-btn--sm"
					data-sound="panel-close"
					onClick={onClose}
					type="button"
				>
					Back
				</button>
				<div>
					<p className="rn-eyebrow">
						{counter ? "Counter offer" : "New trade offer"}
					</p>
					<h2>To {partner.displayName}</h2>
				</div>
				<p className="td-head__note">
					{partner.displayName} answers when they are next on Renown. The offer
					stays open for 14 days.
				</p>
			</header>

			<div className="td-body">
				<div className="rn-panel td-shelf">
					<div aria-label="Whose backpack" className="rn-picks" role="tablist">
						<button
							aria-selected={shelf === "yours"}
							className={shelf === "yours" ? "is-on" : ""}
							onClick={() => setShelf("yours")}
							role="tab"
							type="button"
						>
							Your backpack
						</button>
						<button
							aria-selected={shelf === "theirs"}
							className={shelf === "theirs" ? "is-on" : ""}
							onClick={() => setShelf("theirs")}
							role="tab"
							type="button"
						>
							{partner.displayName}'s backpack
						</button>
					</div>
					{shelf === "yours" ? (
						<Shelf
							empty="Robots drop tokens in any run."
							held={board.inventory}
							label="Offer"
							onPick={pickYours}
							placed={give}
							snapshot={snapshot}
							tips={tips}
						/>
					) : (
						<Shelf
							empty={`${partner.displayName} holds no tokens right now.`}
							held={theirs}
							label="Ask for"
							onPick={pickTheirs}
							placed={get}
							snapshot={snapshot}
							tips={tips}
						/>
					)}
					<p className="td-shelf__hint">
						Press an item to move one. <span>Hold Shift to move {MANY}.</span>
					</p>
				</div>

				<div className="td-counter">
					<div className="td-sides">
						<Tray
							face={{ avatarUrl: you.image, displayName: you.name }}
							heading="You give"
							onPick={(itemId, many) =>
								setGive(takeFromSide(give, itemId, many ? MANY : 1))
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
								setGet(takeFromSide(get, itemId, many ? MANY : 1))
							}
							snapshot={snapshot}
							stacks={get}
							state="plain"
							team="blu"
							tips={tips}
							who={partner.displayName}
						/>
					</div>

					<div className="td-act">
						<label className="td-note">
							<span>A note for {partner.displayName}</span>
							<input
								autoComplete="off"
								className="rn-input"
								maxLength={TRADE_MESSAGE_MAX}
								name="trade-note"
								onChange={(event) => setMessage(event.target.value)}
								placeholder="Optional"
								type="text"
								value={message}
							/>
						</label>
						{warning ? (
							<p className="td-warn" role="status">
								{warning}
							</p>
						) : null}
						<button
							className="rn-btn rn-btn--go td-act__main"
							data-sound="none"
							data-testid="trade-send"
							disabled={empty || sending}
							onClick={send}
							type="button"
						>
							{sending ? "Sending" : "Send offer"}
							<small>
								{empty
									? "Put an item on either side first"
									: `${countLine(give)} for ${countLine(get)}`}
							</small>
						</button>
					</div>
				</div>
			</div>
			<DeskTip snapshot={snapshot} tips={tips} />
		</section>
	);
}

// ---------- A live trade ----------

function sideKey(stacks: readonly TradeStack[]): string {
	return stacks.map((stack) => `${stack.itemId}x${stack.count}`).join(",");
}

function trayState(
	side: LiveTrade["you"],
	status: LiveTrade["status"]
): TrayState {
	if (side.confirmed) {
		return "confirmed";
	}
	if (side.ready) {
		return "ready";
	}
	return side.present || status !== "waiting" ? "choosing" : "away";
}

/** What the counter says under the trays, and what the big button does. */
function liveStep(trade: LiveTrade, locked: boolean, bare: boolean) {
	const name = trade.partner.displayName;
	if (trade.status === "waiting") {
		return {
			line: `Waiting for ${name} to come to the counter. You can lay out your side already.`,
			step: "wait" as const,
		};
	}
	if (trade.you.confirmed) {
		return { line: `Waiting for ${name} to confirm.`, step: "sent" as const };
	}
	if (trade.you.ready && trade.them.ready) {
		return {
			line: "Both ready. Check both sides one last time: a trade cannot be undone.",
			step: "confirm" as const,
		};
	}
	if (trade.you.ready) {
		return { line: `Waiting for ${name} to ready up.`, step: "hold" as const };
	}
	if (locked) {
		return {
			line: `${name} changed their side. Look at it before you ready up.`,
			step: "locked" as const,
		};
	}
	if (bare) {
		return {
			line: "Press an item in your backpack to put it on your side.",
			step: "bare" as const,
		};
	}
	return {
		line: trade.them.ready
			? `${name} is ready. Ready up when both sides look right.`
			: "Ready up when both sides look right.",
		step: "ready" as const,
	};
}

function Chat({
	lines,
	onSend,
	open,
	partner,
	you,
}: {
	lines: LiveTrade["chat"];
	onSend: (text: string) => void;
	open: boolean;
	partner: string;
	you: string;
}) {
	const [draft, setDraft] = useState("");
	const log = useRef<HTMLOListElement | null>(null);
	const count = lines.length;
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new line scrolls
	useEffect(() => {
		log.current?.scrollTo({ top: log.current.scrollHeight });
	}, [count]);
	return (
		<div className="td-chat">
			<ol aria-label="Trade chat" aria-live="polite" ref={log}>
				{lines.length === 0 ? (
					<li className="is-system">Say hello. Chat shows up here.</li>
				) : null}
				{lines.map((line) =>
					line.system ? (
						<li className="is-system" key={line.id}>
							{line.text}
						</li>
					) : (
						<li key={line.id}>
							<b className={line.mine ? "is-red" : "is-blu"}>
								{line.mine ? you : partner}
							</b>
							{" : "}
							{line.text}
						</li>
					)
				)}
			</ol>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					const text = draft.trim();
					if (text) {
						onSend(text);
						setDraft("");
					}
				}}
			>
				<input
					aria-label={`Message to ${partner}`}
					autoComplete="off"
					className="rn-input"
					disabled={!open}
					maxLength={TRADE_CHAT_MAX}
					name="trade-chat"
					onChange={(event) => setDraft(event.target.value)}
					placeholder={open ? "Say something" : "The trade is over"}
					type="text"
					value={draft}
				/>
				<button className="rn-btn rn-btn--sm" disabled={!open} type="submit">
					Send
				</button>
			</form>
		</div>
	);
}

export function LiveDesk({
	board,
	onClose,
	onOfferInstead,
	onTokens,
	snapshot,
	tradeId,
	you,
}: {
	board: TradeBoard;
	onClose: () => void;
	/** The live trade fell through: write the same thing as an offer. */
	onOfferInstead: (partner: TradePlayer, give: readonly TradeStack[]) => void;
	/** Your tokens after the swap. */
	onTokens: (tokens: TradeTokens) => void;
	snapshot: PortalSnapshot;
	tradeId: string;
	you: DeskYou;
}) {
	const tips = useSlotTip();
	const { act, problem, tokens, trade } = useLiveTrade(tradeId);
	// Your side as you just set it, until the counter has answered.
	const [pending, setPending] = useState<readonly TradeStack[] | null>(null);
	const [locked, setLocked] = useState(false);
	const [busy, setBusy] = useState(false);
	const seenTheirs = useRef<string | null>(null);

	const status = trade?.status ?? null;
	const theirKey = trade ? sideKey(trade.them.items) : null;
	const theyAreReady = trade?.them.ready === true;

	useEffect(() => {
		if (!pending) {
			return;
		}
		const timer = window.setTimeout(async () => {
			await act({ items: pending, kind: "items" });
			setPending((current) => (current === pending ? null : current));
		}, 160);
		return () => window.clearTimeout(timer);
	}, [pending, act]);

	// The other side changed: it flashes, and Ready is locked for a moment.
	useEffect(() => {
		if (theirKey === null) {
			return;
		}
		const before = seenTheirs.current;
		seenTheirs.current = theirKey;
		if (before === null || before === theirKey) {
			return;
		}
		playSound("item-drop");
		setLocked(true);
		const timer = window.setTimeout(
			() => setLocked(false),
			TRADE_READY_LOCK_MS
		);
		return () => window.clearTimeout(timer);
	}, [theirKey]);

	useEffect(() => {
		if (theyAreReady) {
			playSound("notify");
		}
	}, [theyAreReady]);

	useEffect(() => {
		if (status === "complete") {
			playSound("bought");
		} else if (status === "cancelled" || status === "expired") {
			playSound("panel-close");
		}
	}, [status]);

	// Told once: the answer changes the page above, which would tell it again.
	const toldTokens = useRef<TradeTokens | null>(null);
	useEffect(() => {
		if (tokens && toldTokens.current !== tokens) {
			toldTokens.current = tokens;
			onTokens(tokens);
		}
	}, [tokens, onTokens]);

	// Invited: opening the window is coming to the counter.
	const mustJoin =
		trade !== null &&
		trade.status === "waiting" &&
		!trade.you.present &&
		trade.closedAt === null;
	useEffect(() => {
		if (mustJoin) {
			void act({ kind: "join" });
		}
	}, [mustJoin, act]);

	if (!trade) {
		return (
			<section className="td" data-mode="live" data-testid="trade-desk">
				<div aria-live="polite" className="rn-empty" role="status">
					<strong>{problem ?? "Walking up to the counter"}</strong>
					{problem ? (
						<button
							className="rn-btn rn-btn--sm"
							onClick={onClose}
							type="button"
						>
							Back
						</button>
					) : null}
				</div>
			</section>
		);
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
	async function press(action: Parameters<typeof act>[0]) {
		setBusy(true);
		const done = await act(action);
		setBusy(false);
		if (!done) {
			playSound("error");
		}
	}
	async function leave() {
		if (!over) {
			await act({ kind: "leave" });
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
			<header className="td-head">
				<button
					className="rn-btn rn-btn--sm"
					data-sound="panel-close"
					onClick={leave}
					type="button"
				>
					{over ? "Back" : "Leave the counter"}
				</button>
				<div>
					<p className="rn-eyebrow">Live trade</p>
					<h2>With {partner.displayName}</h2>
				</div>
				<p className="td-head__note">
					Each of you fills your own side. Nothing moves until both are ready
					and both press Make trade.
				</p>
			</header>

			<div className="td-body">
				<div className="rn-panel td-shelf">
					<h3>Your backpack</h3>
					<Shelf
						empty="Robots drop tokens in any run."
						held={board.inventory}
						label="Put down"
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
					<p className="td-shelf__hint">
						Press an item to move one. <span>Hold Shift to move {MANY}.</span>
					</p>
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
											place(takeFromSide(mine, itemId, many ? MANY : 1))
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

					{over ? (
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
										onClick={() => onOfferInstead(partner, mine)}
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
					) : (
						<div className="td-act">
							<p
								aria-live="polite"
								className={`td-line td-line--${step}`}
								role="status"
							>
								{problem ?? line}
							</p>
							<div className="td-act__row">
								{step === "confirm" ? (
									<button
										className="rn-btn rn-btn--gold td-act__main"
										data-sound="none"
										data-testid="trade-confirm"
										disabled={busy}
										onClick={() => press({ kind: "confirm" })}
										type="button"
									>
										Make trade
										<small>
											{countLine(mine)} for {countLine(trade.them.items)}
										</small>
									</button>
								) : null}
								{step === "hold" || step === "sent" || step === "confirm" ? (
									<button
										className="rn-btn"
										data-testid="trade-unready"
										disabled={busy}
										onClick={() => press({ kind: "ready", ready: false })}
										type="button"
									>
										Not ready
									</button>
								) : (
									<button
										className="rn-btn rn-btn--go td-act__main"
										data-testid="trade-ready"
										disabled={busy || step !== "ready" || pending !== null}
										onClick={() => press({ kind: "ready", ready: true })}
										type="button"
									>
										Ready to trade
										<small>
											{countLine(mine)} for {countLine(trade.them.items)}
										</small>
									</button>
								)}
							</div>
						</div>
					)}

					<Chat
						lines={trade.chat}
						onSend={(text) => void act({ kind: "chat", text })}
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
