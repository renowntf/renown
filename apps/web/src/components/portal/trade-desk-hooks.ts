"use client";

// State of the two desks: the other merc's backpack for an offer, and the
// running counter of a live trade with its sounds and timers.

import type { TradeStack } from "@renown/game-data";
import { TRADE_READY_LOCK_MS } from "@renown/game-data";
import { useEffect, useMemo, useRef, useState } from "react";

import { oneAtATime } from "@/lib/one-at-a-time";
import { playSound } from "../sound";
import { tryUntilDone } from "../trade-state";
import {
	type LiveTradeAction,
	loadTradeInventory,
	useLiveTrade,
} from "../use-trades";
import { isAbortError, problemOf, sideKey } from "./trade-desk-rules";

/** A join that failed is sent again after this long, for as long as an invite
 * lasts (90 seconds). */
const JOIN_AGAIN_MS = 3000;
const JOIN_TRIES = 30;

/** The other merc's backpack, as the shelf shows it. */
export interface PartnerBackpack {
	items: readonly TradeStack[];
	/** Why not everything in it is here, in words for the player. */
	note: string | null;
}

/** The other merc's backpack, or null while it is on its way. */
export function usePartnerBackpack(
	partnerId: string,
	/** Their offer you are answering. */
	counterOf?: string
): PartnerBackpack | null {
	const [theirs, setTheirs] = useState<PartnerBackpack | null>(null);
	useEffect(() => {
		const controller = new AbortController();
		loadTradeInventory(partnerId, controller.signal, counterOf)
			.then(({ hidden, items }) =>
				setTheirs({
					items,
					note: hidden
						? "This merc keeps their backpack private. You can ask for bars."
						: null,
				})
			)
			.catch((error: unknown) => {
				if (!isAbortError(error)) {
					setTheirs({ items: [], note: problemOf(error) });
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
	const { act, lost, problem, trade } = useLiveTrade(tradeId);
	// Your side as you just set it, until the counter has answered.
	const [pending, setPending] = useState<readonly TradeStack[] | null>(null);
	const [locked, setLocked] = useState(false);
	const [busy, setBusy] = useState(false);
	const seenTheirs = useRef<string | null>(null);

	const status = trade?.status ?? null;
	const theirKey = trade ? sideKey(trade.them.items) : null;
	const theyAreReady = trade?.them.ready === true;

	const putItems = useMemo(
		() =>
			oneAtATime((items: readonly TradeStack[]) =>
				act({ items, kind: "items" })
			),
		[act]
	);
	useEffect(() => {
		if (!pending) {
			return;
		}
		const timer = window.setTimeout(async () => {
			await putItems(pending);
			setPending((current) => (current === pending ? null : current));
		}, 160);
		return () => window.clearTimeout(timer);
	}, [pending, putItems]);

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
		if (!mustJoin) {
			return;
		}
		return tryUntilDone(() => act({ kind: "join" }), JOIN_AGAIN_MS, JOIN_TRIES);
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

	return {
		act,
		busy,
		locked,
		lost,
		pending,
		press,
		problem,
		setPending,
		trade,
	};
}
