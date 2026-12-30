"use client";

// State of the trading post (trading.tsx) that runs on fetches and the
// address: the mercs to trade with, a trade link in the address, and copying
// your own link. The clock the offers count down on is use-now.ts.

import type { TradePartner } from "@renown/game-data";
import {
	type Dispatch,
	type SetStateAction,
	useEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { toast } from "sonner";

import { counterAsked, takeCounter, watchCounter } from "../trade-door";
import { findTradePartners, loadTradeInventory } from "../use-trades";
import { isAbortError, problemOf } from "./trade-desk-rules";
import { type Desk, TRADE_PARAM } from "./trading-model";

/** The mercs to trade with: friends and squadmates, or whoever the name finds. */
export function useTradePartners(
	query: string,
	ready: boolean
): readonly TradePartner[] | null {
	const [partners, setPartners] = useState<readonly TradePartner[] | null>(
		null
	);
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
						if (!isAbortError(error)) {
							// The last list stays; the API says why, such as too many
							// searches in a minute.
							setPartners((current) => current ?? []);
							toast.error(problemOf(error), { id: "trade-search" });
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
	return partners;
}

/** A trade link opens an offer to its owner. */
export function useTradeLink(
	ready: boolean,
	ownId: string | null,
	setDesk: Dispatch<SetStateAction<Desk | null>>
) {
	const linkTaken = useRef(false);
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
			.catch((error: unknown) => toast.error(problemOf(error)));
	}, [ready, ownId, setDesk]);
}

/** Accept on an invite's card opens the counter of that live trade. */
export function useAskedCounter(
	ready: boolean,
	goToCounter: (tradeId: string) => void
) {
	const asked = useSyncExternalStore(watchCounter, counterAsked, () => null);
	const go = useRef(goToCounter);
	go.current = goToCounter;
	useEffect(() => {
		if (ready && asked) {
			takeCounter();
			go.current(asked);
		}
	}, [asked, ready]);
}

/** Copies a link, and says Copied for a moment after. */
export function useCopyLink() {
	const [copied, setCopied] = useState(false);
	async function copy(link: string) {
		try {
			await navigator.clipboard.writeText(link);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 2400);
		} catch {
			toast.error("Could not copy. Select the link and copy it by hand.");
		}
	}
	return { copied, copy };
}
