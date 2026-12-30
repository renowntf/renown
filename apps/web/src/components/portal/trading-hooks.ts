"use client";

// State of the trading post (trading.tsx) that runs on fetches and the
// address: the mercs to trade with, a trade link in the address, and copying
// your own link. The clock the offers count down on is use-now.ts.

import type { TradeBoard } from "@renown/game-data";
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
import { offersTaken } from "../trade-state";
import {
	findTradePartners,
	loadTradeInventory,
	TradeError,
} from "../use-trades";
import { dropItemsParam } from "./items-address";
import { problemOf } from "./trade-desk-rules";
import {
	afterFailedLook,
	type Desk,
	openFromLink,
	type PartnerLook,
	TRADE_PARAM,
} from "./trading-model";

/** Mercs come online and go: the list is asked for again after this long. */
const PARTNERS_AGAIN_MS = 30_000;

/** The mercs to trade with: friends and squadmates, or whoever the name finds.
 * Asked for again every half minute while the page is looked at. */
export function useTradePartners(
	query: string,
	ready: boolean
): PartnerLook & { retry: () => void } {
	const [look, setLook] = useState<PartnerLook>({
		partners: null,
		problem: null,
	});
	const [tick, setTick] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: tick asks again
	useEffect(() => {
		if (!ready) {
			return;
		}
		const controller = new AbortController();
		let asking = false;
		let answered = false;
		let timer: number | undefined;
		async function ask() {
			if (asking || document.hidden) {
				return;
			}
			asking = true;
			window.clearTimeout(timer);
			try {
				const partners = await findTradePartners(
					query.trim(),
					controller.signal
				);
				if (controller.signal.aborted) {
					return;
				}
				answered = true;
				setLook({ partners, problem: null });
			} catch (error) {
				if (controller.signal.aborted) {
					return;
				}
				setLook((current) =>
					afterFailedLook(current, problemOf(error), answered)
				);
			}
			asking = false;
			timer = window.setTimeout(ask, PARTNERS_AGAIN_MS);
		}
		timer = window.setTimeout(ask, query ? 250 : 0);
		document.addEventListener("visibilitychange", ask);
		return () => {
			controller.abort();
			window.clearTimeout(timer);
			document.removeEventListener("visibilitychange", ask);
		};
	}, [query, ready, tick]);
	return { ...look, retry: () => setTick((current) => current + 1) };
}

/** Whether asking again can bring no other answer: no such merc. */
function leadsNowhere(error: unknown): boolean {
	return (
		error instanceof TradeError &&
		(error.body.status === 404 || error.body.status === 409)
	);
}

/** A trade link opens an offer to its owner, once: the address lets go of the
 * link when it is answered. A lookup that failed keeps it for a reload. */
export function useTradeLink(
	ready: boolean,
	ownId: string | null,
	setDesk: Dispatch<SetStateAction<Desk | null>>
) {
	useEffect(() => {
		if (!(ready && ownId)) {
			return;
		}
		const target = new URLSearchParams(window.location.search).get(TRADE_PARAM);
		if (!target) {
			return;
		}
		if (target === ownId) {
			dropItemsParam(TRADE_PARAM);
			return;
		}
		const controller = new AbortController();
		loadTradeInventory(target, controller.signal)
			.then(({ player }) => {
				if (controller.signal.aborted) {
					return;
				}
				dropItemsParam(TRADE_PARAM);
				if (player) {
					setDesk((current) => openFromLink(current, player));
				} else {
					toast.error("That trade link leads to no merc.");
				}
			})
			.catch((error: unknown) => {
				if (controller.signal.aborted) {
					return;
				}
				if (leadsNowhere(error)) {
					dropItemsParam(TRADE_PARAM);
				}
				toast.error(problemOf(error));
			});
		return () => controller.abort();
	}, [ready, ownId, setDesk]);
}

/** The other merc accepted an offer you sent: the board tells of it, and the
 * backpack and the purse are read again. */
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
