"use client";

// Trading, as the site talks to the API about it. The board (offers, invites,
// what you hold) is asked for now and then; a live trade is asked for every
// second while its window is open, the way Steam's trade window does it.

import { env } from "@renown/env/web";
import type {
	ChatReportReason,
	LiveTrade,
	TradeBoard,
	TradeOffer,
	TradePartner,
	TradePlayer,
	TradeStack,
} from "@renown/game-data";
import { useCallback, useEffect, useRef, useState } from "react";

import { isRecord } from "@/lib/api-read";

import { reloadMyCosmetics } from "./cosmetics/my-cosmetics";
import type * as TradeAnswers from "./trade-answers";
import {
	type BoardAnswer,
	keepBoard,
	type KeptBoard,
	NO_BOARD,
	offersTaken,
	otherSideMoved,
	shownBoard,
	type TradeBoardStatus,
} from "./trade-state";
import { TRADING_LIVE } from "./trading-live";

/** The item table behind the parsers is large, and this file is part of every
 * page: they come only once there is a trade answer to read. */
const parsers = (): Promise<typeof TradeAnswers> => import("./trade-answers");

/** How often the board is asked for: with the trading post open, and from
 * any other screen (so an invite still reaches you). */
const BOARD_OPEN_MS = 5000;
const BOARD_IDLE_MS = 30_000;
/** An API with trading switched off answers 404. Ask again only much later. */
const BOARD_CLOSED_MS = 5 * 60_000;
const LIVE_POLL_MS = 1000;
/** So many looks at a live trade in a row failed: the merc is told. */
const LIVE_LOST_AFTER = 3;

export { TRADING_LIVE };

/**
 * Whether trading is open: trading is switched on and the API answered the
 * trade board. While only staff try it, the API answers everybody else 404, so
 * it stays closed for them with the switch on. Tests pass `live` themselves.
 */
export function tradingOpen(
	state: Pick<TradeBoardState, "status">,
	live: boolean = TRADING_LIVE
): boolean {
	return live && state.status === "ready";
}

export interface TradeBoardState {
	board: TradeBoard | null;
	refresh: () => void;
	status: TradeBoardStatus;
	/** A swap was made: what you hold is read again. */
	traded: () => void;
}

/** The request failed in a way the player should read about. */
export class TradeError extends Error {
	/** What the API sent along, such as the trade as it is now. */
	readonly body: Record<string, unknown>;
	constructor(message: string, body: Record<string, unknown>) {
		super(message);
		this.name = "TradeError";
		this.body = body;
	}
}

async function call(
	path: string,
	body?: unknown,
	signal?: AbortSignal
): Promise<Record<string, unknown>> {
	const response = await fetch(
		new URL(`/api/renown/trades${path}`, env.NEXT_PUBLIC_SERVER_URL),
		{
			body: body === undefined ? undefined : JSON.stringify(body),
			cache: "no-store",
			credentials: "include",
			headers:
				body === undefined ? undefined : { "Content-Type": "application/json" },
			method: body === undefined ? "GET" : "POST",
			signal,
		}
	);
	const answer: unknown = await response.json().catch(() => null);
	const record = isRecord(answer) ? answer : {};
	if (!response.ok) {
		throw new TradeError(
			typeof record.error === "string" && response.status !== 404
				? record.error
				: "The trading post did not answer. Try again.",
			{ ...record, status: response.status }
		);
	}
	return record;
}

/** The other merc accepted an offer you sent: the board tells of it, and what
 * you hold is read again. */
export function useOffersTaken(board: TradeBoard | null, onTaken: () => void) {
	const before = useRef<TradeBoard | null>(null);
	const taken = useRef(onTaken);
	taken.current = onTaken;
	useEffect(() => {
		if (!board) {
			return;
		}
		const news = offersTaken(before.current, board);
		before.current = board;
		if (news.length > 0) {
			taken.current();
		}
	}, [board]);
}

/**
 * The trade board of the merc on screen (`playerId`). While `online` is false
 * it sends nothing and the last board stays, so an offer being written and a
 * live trade are still there when the network is back. The next merc in this
 * browser starts from nothing. `open` is true while the trading post is on
 * screen. `readRecord` reads the merc's record, which has their tokens, again
 * after a swap, on whatever screen they hear of it.
 */
export function useTradeBoard(
	playerId: string | null,
	online: boolean,
	open: boolean,
	readRecord: () => void
): TradeBoardState {
	const [kept, setKept] = useState<KeptBoard>(NO_BOARD);
	const [tick, setTick] = useState(0);
	const refresh = useCallback(() => setTick((value) => value + 1), []);
	const askedFor = TRADING_LIVE && online ? playerId : null;
	const record = useRef(readRecord);
	record.current = readRecord;
	const traded = useCallback(() => {
		reloadMyCosmetics();
		record.current();
	}, []);
	const shown = shownBoard(kept, playerId);
	useOffersTaken(shown.board, traded);

	// biome-ignore lint/correctness/useExhaustiveDependencies: tick asks again
	useEffect(() => {
		if (askedFor === null) {
			return;
		}
		const controller = new AbortController();
		let timer: number | undefined;
		const keep = (answer: BoardAnswer) =>
			setKept((current) => keepBoard(current, askedFor, answer));
		async function load() {
			window.clearTimeout(timer);
			if (document.visibilityState === "hidden") {
				return;
			}
			let wait = open ? BOARD_OPEN_MS : BOARD_IDLE_MS;
			try {
				const answer = await call("", undefined, controller.signal);
				const { parseTradeBoard } = await parsers();
				if (controller.signal.aborted) {
					return;
				}
				const next = parseTradeBoard(answer);
				keep(next ? { board: next, kind: "board" } : { kind: "failed" });
			} catch (error) {
				if (controller.signal.aborted) {
					return;
				}
				if (error instanceof TradeError && error.body.status === 404) {
					keep({ kind: "closed" });
					wait = BOARD_CLOSED_MS;
				} else {
					keep({ kind: "failed" });
				}
			}
			timer = window.setTimeout(load, wait);
		}
		void load();
		document.addEventListener("visibilitychange", load);
		return () => {
			controller.abort();
			window.clearTimeout(timer);
			document.removeEventListener("visibilitychange", load);
		};
	}, [askedFor, open, tick]);

	if (!TRADING_LIVE) {
		return { board: null, refresh, status: "closed", traded };
	}
	return { ...shown, refresh, traded };
}

export async function findTradePartners(
	query: string,
	signal?: AbortSignal
): Promise<readonly TradePartner[]> {
	const { parseTradePartners } = await parsers();
	return parseTradePartners(
		await call(`/partners?q=${encodeURIComponent(query)}`, undefined, signal)
	);
}

/** What another merc holds that can be traded. */
export async function loadTradeInventory(
	playerId: string,
	signal?: AbortSignal,
	/** Their offer you are answering: what lies in it is shown too. */
	counterOf?: string
): Promise<{
	/** They keep it private: only bars can be asked for. */
	hidden: boolean;
	items: readonly TradeStack[];
	player: TradePlayer | null;
}> {
	const answering = counterOf
		? `?counter=${encodeURIComponent(counterOf)}`
		: "";
	const { parseTradePlayer, parseTradeStacks } = await parsers();
	const answer = await call(
		`/inventory/${encodeURIComponent(playerId)}${answering}`,
		undefined,
		signal
	);
	return {
		hidden: answer.hidden === true,
		items: parseTradeStacks(answer.items),
		player: parseTradePlayer(answer.player),
	};
}

/** A blocked merc cannot send you offers or invites. */
export async function blockTrader(id: string, blocked: boolean): Promise<void> {
	await call("/blocks", { blocked, id });
}

/** Whether other mercs see what is in your backpack. */
export async function hideTradeGoods(hidesGoods: boolean): Promise<void> {
	await call("/choices", { hidesGoods });
}

/** Tells the admins about an offer or a live trade you are in. */
export async function reportTrade(report: {
	id: string;
	note: string;
	reason: ChatReportReason;
}): Promise<void> {
	await call("/reports", report);
}

export interface OfferDraft {
	counterOf: string | null;
	get: readonly TradeStack[];
	give: readonly TradeStack[];
	/** One for each offer: a second try with the same key sends no second. */
	key: string;
	message: string;
	to: string;
}

export async function sendTradeOffer(
	draft: OfferDraft
): Promise<TradeOffer | null> {
	// Loaded first: an offer that was sent is never told as a failure.
	const { parseTradeOffer } = await parsers();
	return parseTradeOffer((await call("/offers", draft)).offer);
}

/** Accept, decline or cancel. Accepting names the contents on screen, so an
 * offer that is not what the merc saw is refused. */
export async function answerTradeOffer(
	offer: Pick<TradeOffer, "hash" | "id">,
	action: "accept" | "cancel" | "decline"
): Promise<TradeOffer | null> {
	const { parseTradeOffer } = await parsers();
	const answer = await call(
		`/offers/${encodeURIComponent(offer.id)}/${action}`,
		action === "accept" ? { hash: offer.hash } : {}
	);
	return parseTradeOffer(answer.offer);
}

export async function startLiveTrade(
	partnerId: string
): Promise<LiveTrade | null> {
	const { parseLiveTrade } = await parsers();
	return parseLiveTrade((await call("/live", { with: partnerId })).trade);
}

/** Turns down an invite, or walks away from a trade without its window. */
export async function leaveLiveTrade(tradeId: string): Promise<void> {
	await call(`/live/${encodeURIComponent(tradeId)}/leave`, {});
}

export type LiveTradeAction =
	| { kind: "chat"; text: string }
	| { kind: "confirm" }
	| { items: readonly TradeStack[]; kind: "items" }
	| { kind: "join" }
	| { kind: "leave" }
	| { kind: "ready"; ready: boolean };

export interface LiveTradeState {
	act: (action: LiveTradeAction) => Promise<boolean>;
	/** The last few looks at the trade got no answer. The next ones go on. */
	lost: boolean;
	/** The last thing the counter refused, in words for the player. */
	problem: string | null;
	trade: LiveTrade | null;
}

/**
 * One live trade, kept fresh while its window is open. Every request names
 * the revision this window shows; the API sends the whole trade back only
 * when it has changed.
 */
export function useLiveTrade(tradeId: string | null): LiveTradeState {
	const [trade, setTrade] = useState<LiveTrade | null>(null);
	const [problem, setProblem] = useState<string | null>(null);
	const [lost, setLost] = useState(false);
	const rev = useRef(0);
	const shown = useRef<LiveTrade | null>(null);

	const take = useCallback((next: LiveTrade | null) => {
		// An answer that is older than what is on screen is dropped.
		if (!next || next.rev < rev.current) {
			return;
		}
		if (otherSideMoved(shown.current, next)) {
			setProblem(null);
		}
		rev.current = next.rev;
		shown.current = next;
		setTrade(next);
	}, []);

	useEffect(() => {
		rev.current = 0;
		shown.current = null;
		setTrade(null);
		setProblem(null);
		setLost(false);
		if (!tradeId) {
			return;
		}
		const controller = new AbortController();
		let timer: number | undefined;
		let over = false;
		let failed = 0;
		async function poll() {
			window.clearTimeout(timer);
			try {
				const { parseLiveTrade } = await parsers();
				const answer = await call(
					`/live/${encodeURIComponent(tradeId ?? "")}?rev=${rev.current}`,
					undefined,
					controller.signal
				);
				const next = parseLiveTrade(answer.trade);
				take(next);
				over = next ? next.closedAt !== null : over;
				failed = 0;
				setLost(false);
			} catch (error) {
				if (controller.signal.aborted) {
					return;
				}
				if (error instanceof TradeError && error.body.status === 404) {
					setLost(false);
					setProblem("That trade is no longer at the counter.");
					return;
				}
				failed += 1;
				if (failed >= LIVE_LOST_AFTER) {
					setLost(true);
				}
			}
			// A finished trade does not change any more.
			if (!over) {
				timer = window.setTimeout(poll, LIVE_POLL_MS);
			}
		}
		void poll();
		return () => {
			controller.abort();
			window.clearTimeout(timer);
		};
	}, [tradeId, take]);

	const act = useCallback(
		async (action: LiveTradeAction): Promise<boolean> => {
			if (!tradeId) {
				return false;
			}
			const { kind, ...fields } = action;
			let parse: typeof TradeAnswers.parseLiveTrade | null = null;
			try {
				// A join is sent by itself, again and again: what it was refused
				// with stays until one goes through.
				if (kind !== "join") {
					setProblem(null);
				}
				parse = (await parsers()).parseLiveTrade;
				const answer = await call(
					`/live/${encodeURIComponent(tradeId)}/${kind}`,
					{ ...fields, rev: rev.current }
				);
				take(parse(answer.trade));
				if (kind === "join") {
					setProblem(null);
				}
				return true;
			} catch (error) {
				if (error instanceof TradeError) {
					take(parse?.(error.body.trade) ?? null);
					setProblem(error.message);
				} else {
					setProblem("No connection to the trading post.");
				}
				return false;
			}
		},
		[tradeId, take]
	);

	return { act, lost, problem, trade };
}
