"use client";

// Trading, as the site talks to the API about it. The board (offers, invites,
// what you hold) is asked for now and then; a live trade is asked for every
// second while its window is open, the way Steam's trade window does it.

import { env } from "@renown/env/web";
import type {
	LiveTrade,
	TradeBoard,
	TradeOffer,
	TradePartner,
	TradePlayer,
	TradeStack,
	TradeTokens,
} from "@renown/game-data";
import {
	parseLiveTrade,
	parseTradeBoard,
	parseTradeOffer,
	parseTradePartners,
	parseTradePlayer,
	parseTradeStacks,
	parseTradeTokens,
} from "@renown/game-data";
import { useCallback, useEffect, useRef, useState } from "react";

import { isRecord } from "@/lib/api-read";

/** How often the board is asked for: with the trading post open, and from
 * any other screen (so an invite still reaches you). */
const BOARD_OPEN_MS = 5000;
const BOARD_IDLE_MS = 30_000;
/** An API from before trading answers 404. Ask again only much later. */
const BOARD_CLOSED_MS = 5 * 60_000;
const LIVE_POLL_MS = 1000;

/**
 * Trading is switched off until the API has a reviewed trades service. While
 * it is false the site never asks /api/renown/trades (the live API has no
 * such route, so every ask was a 404) and every way to trading stays hidden.
 * Turn it on in the same change that adds the server route; the route guard
 * in app/api-routes.test.ts fails if the two disagree.
 */
export const TRADING_LIVE: boolean = false;

/**
 * Whether trading is open: trading is switched on and the API answered the
 * trade board.
 */
export function tradingOpen(state: Pick<TradeBoardState, "status">): boolean {
	return TRADING_LIVE && state.status === "ready";
}

export type TradeBoardStatus =
	/** The API has no trading yet. */
	"closed" | "error" | "loading" | "ready";

export interface TradeBoardState {
	board: TradeBoard | null;
	refresh: () => void;
	status: TradeBoardStatus;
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

/**
 * The signed-in merc's trade board. While `enabled` is false it sends
 * nothing. `open` is true while the trading post is on screen.
 */
export function useTradeBoard(
	enabled: boolean,
	open: boolean
): TradeBoardState {
	const [board, setBoard] = useState<TradeBoard | null>(null);
	const [status, setStatus] = useState<TradeBoardStatus>("loading");
	const [tick, setTick] = useState(0);
	const refresh = useCallback(() => setTick((value) => value + 1), []);
	const asking = TRADING_LIVE && enabled;

	// biome-ignore lint/correctness/useExhaustiveDependencies: tick asks again
	useEffect(() => {
		if (!asking) {
			return;
		}
		const controller = new AbortController();
		let timer: number | undefined;
		async function load() {
			window.clearTimeout(timer);
			if (document.visibilityState === "hidden") {
				return;
			}
			let wait = open ? BOARD_OPEN_MS : BOARD_IDLE_MS;
			try {
				const next = parseTradeBoard(
					await call("", undefined, controller.signal)
				);
				if (next) {
					setBoard(next);
					setStatus("ready");
				} else {
					setStatus((current) => (current === "ready" ? current : "error"));
				}
			} catch (error) {
				if (error instanceof Error && error.name === "AbortError") {
					return;
				}
				if (error instanceof TradeError && error.body.status === 404) {
					setBoard(null);
					setStatus("closed");
					wait = BOARD_CLOSED_MS;
				} else {
					// A failed request keeps the last board on screen.
					setStatus((current) => (current === "ready" ? current : "error"));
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
	}, [asking, open, tick]);

	if (!TRADING_LIVE) {
		return { board: null, refresh, status: "closed" };
	}
	return enabled
		? { board, refresh, status }
		: { board: null, refresh, status: "loading" };
}

export async function findTradePartners(
	query: string,
	signal?: AbortSignal
): Promise<readonly TradePartner[]> {
	return parseTradePartners(
		await call(`/partners?q=${encodeURIComponent(query)}`, undefined, signal)
	);
}

/** What another merc holds that can be traded. */
export async function loadTradeInventory(
	playerId: string,
	signal?: AbortSignal
): Promise<{ items: readonly TradeStack[]; player: TradePlayer | null }> {
	const answer = await call(
		`/inventory/${encodeURIComponent(playerId)}`,
		undefined,
		signal
	);
	return {
		items: parseTradeStacks(answer.items),
		player: parseTradePlayer(answer.player),
	};
}

export interface OfferDraft {
	counterOf: string | null;
	get: readonly TradeStack[];
	give: readonly TradeStack[];
	message: string;
	to: string;
}

export async function sendTradeOffer(
	draft: OfferDraft
): Promise<TradeOffer | null> {
	return parseTradeOffer((await call("/offers", draft)).offer);
}

/** Accept, decline or cancel. Accepting sends your tokens back as they are
 * after the swap. */
export async function answerTradeOffer(
	offerId: string,
	action: "accept" | "cancel" | "decline"
): Promise<{ offer: TradeOffer | null; tokens: TradeTokens | null }> {
	const answer = await call(
		`/offers/${encodeURIComponent(offerId)}/${action}`,
		{}
	);
	return {
		offer: parseTradeOffer(answer.offer),
		tokens: action === "accept" ? parseTradeTokens(answer.tokens) : null,
	};
}

export async function startLiveTrade(
	partnerId: string
): Promise<LiveTrade | null> {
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
	/** The last thing the counter refused, in words for the player. */
	problem: string | null;
	/** Your tokens after the swap, once the trade is complete. */
	tokens: TradeTokens | null;
	trade: LiveTrade | null;
}

/**
 * One live trade, kept fresh while its window is open. Every request names
 * the revision this window shows; the API sends the whole trade back only
 * when it has changed.
 */
export function useLiveTrade(tradeId: string | null): LiveTradeState {
	const [trade, setTrade] = useState<LiveTrade | null>(null);
	const [tokens, setTokens] = useState<TradeTokens | null>(null);
	const [problem, setProblem] = useState<string | null>(null);
	const rev = useRef(0);

	const take = useCallback((answer: Record<string, unknown>) => {
		const next = parseLiveTrade(answer.trade);
		// An answer that is older than what is on screen is dropped.
		if (!next || next.rev < rev.current) {
			return;
		}
		rev.current = next.rev;
		setTrade(next);
		if (next.status === "complete") {
			setTokens(parseTradeTokens(answer.tokens));
		}
	}, []);

	useEffect(() => {
		rev.current = 0;
		setTrade(null);
		setTokens(null);
		setProblem(null);
		if (!tradeId) {
			return;
		}
		const controller = new AbortController();
		let timer: number | undefined;
		let over = false;
		async function poll() {
			window.clearTimeout(timer);
			try {
				const answer = await call(
					`/live/${encodeURIComponent(tradeId ?? "")}?rev=${rev.current}`,
					undefined,
					controller.signal
				);
				take(answer);
				const next = parseLiveTrade(answer.trade);
				over = next ? next.closedAt !== null : over;
			} catch (error) {
				if (error instanceof Error && error.name === "AbortError") {
					return;
				}
				if (error instanceof TradeError && error.body.status === 404) {
					setProblem("That trade is no longer at the counter.");
					return;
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
			try {
				setProblem(null);
				take(
					await call(`/live/${encodeURIComponent(tradeId)}/${kind}`, {
						...fields,
						rev: rev.current,
					})
				);
				return true;
			} catch (error) {
				if (error instanceof TradeError) {
					take(error.body);
					setProblem(error.message);
				} else {
					setProblem("No connection to the trading post.");
				}
				return false;
			}
		},
		[tradeId, take]
	);

	return { act, problem, tokens, trade };
}
