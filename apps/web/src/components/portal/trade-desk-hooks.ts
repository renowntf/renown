"use client";

// State of the two desks: the other merc's backpack for an offer, and the
// running counter of a live trade with its sounds and timers.

import type { TradeStack } from "@renown/game-data";
import { TRADE_READY_LOCK_MS } from "@renown/game-data";
import { useEffect, useRef, useState } from "react";

import { playSound } from "../sound";
import {
	type LiveTradeAction,
	loadTradeInventory,
	useLiveTrade,
} from "../use-trades";
import { isAbortError, sideKey } from "./trade-desk-rules";

/** The other merc's backpack, or null while it is on its way. */
export function usePartnerBackpack(
	partnerId: string,
	/** Their offer you are answering. */
	counterOf?: string
): readonly TradeStack[] | null {
	const [theirs, setTheirs] = useState<readonly TradeStack[] | null>(null);
	useEffect(() => {
		const controller = new AbortController();
		loadTradeInventory(partnerId, controller.signal, counterOf)
			.then((answer) => setTheirs(answer.items))
			.catch((error: unknown) => {
				if (!isAbortError(error)) {
					setTheirs([]);
				}
			});
		return () => controller.abort();
	}, [counterOf, partnerId]);
	return theirs;
}

/** A live trade as the counter runs it. */
export function useLiveDesk(
	tradeId: string,
	/** The swap is made. */
	onTraded: () => void
) {
	const { act, problem, trade } = useLiveTrade(tradeId);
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

	// Told once: the page above asks for the backpack again.
	const told = useRef(false);
	useEffect(() => {
		if (status === "complete" && !told.current) {
			told.current = true;
			onTraded();
		}
	}, [status, onTraded]);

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

	/** Sends one step of the trade; a refusal buzzes. */
	async function press(action: LiveTradeAction) {
		setBusy(true);
		const done = await act(action);
		setBusy(false);
		if (!done) {
			playSound("error");
		}
	}

	return { act, busy, locked, pending, press, problem, setPending, trade };
}
