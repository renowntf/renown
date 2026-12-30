"use client";

// Mount once per page, where the session, the party and the trade board are
// known: it runs the notification poll, turns trade and party news into
// notices until the API sends them, and answers the cards' buttons (join a
// party, open an offer, join a ready match).

import type {
	NotificationActionId,
	PlaylistState,
	RenownNotification,
} from "@renown/game-data";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef } from "react";

import { usePushSync } from "../../lib/push/push-client";
import { leavesSite } from "../../lib/site";
import { useSession } from "../../lib/use-session";
import { playSound } from "../sound";
import {
	notificationActions,
	useNotificationsPoll,
} from "../use-notifications";
import { askForCounter } from "../trade-door";
import type { PartyState } from "../use-party";
import { leaveLiveTrade, type TradeBoardState } from "../use-trades";
import { NotificationCards } from "./notification-cards";
import {
	endedInvites,
	partyChanges,
	partyNotifications,
	TRADE_LINK,
	tradeNotifications,
} from "./notification-producers";
import { safeLink } from "./notification-view";

type Navigate = (path: string) => void;

/** Opens a notice's link: a hash on this page, a page of the site, the
 * manual in this tab, or a third-party site in a new tab. */
export function followLink(link: string | null, navigate: Navigate) {
	const target = safeLink(link);
	if (!target) {
		return;
	}
	const url = new URL(target, window.location.origin);
	if (url.origin !== window.location.origin) {
		if (leavesSite(url.toString())) {
			window.open(url.toString(), "_blank", "noopener");
		} else {
			window.location.assign(url.toString());
		}
		return;
	}
	if (
		url.pathname === window.location.pathname &&
		url.search === window.location.search
	) {
		if (url.hash) {
			window.location.hash = url.hash;
		}
		return;
	}
	navigate(`${url.pathname}${url.search}${url.hash}`);
}

type Handler = (
	item: RenownNotification,
	action: NotificationActionId | "open",
	navigate: Navigate
) => void;
let current: Handler | null = null;

/**
 * Answers a notice's button from anywhere (the card stack, the bell's list).
 * Before the center is mounted, it only opens the link. `navigate` is the
 * caller's own way to a page: the bell's drawer has to wait for it on a phone.
 */
export function runNotificationAction(
	item: RenownNotification,
	action: NotificationActionId | "open",
	navigate: Navigate
) {
	if (current) {
		current(item, action, navigate);
		return;
	}
	notificationActions.markRead([item.id]);
	followLink(item.link, navigate);
}

export function NotificationCenter({
	enabled,
	lead,
	party,
	playlists,
	trades,
}: {
	enabled: boolean;
	/** A card kept first in the stack (NotificationCards). */
	lead?: ReactNode;
	party: PartyState;
	playlists: readonly PlaylistState[];
	trades: TradeBoardState;
}) {
	const router = useRouter();
	const { data: session } = useSession();
	const merc = enabled ? (session?.user.id ?? null) : null;
	useNotificationsPoll(merc);
	usePushSync(merc);

	// The site's own notices, made again from every trade and party answer.
	// The playlists change with the clock; they are read, not watched. With
	// the party known, its queue is what says a match is ready: once it is
	// not (the merc cancelled), the API's notice of it goes too.
	const board = trades.board;
	const status = party.status;
	const shownPlaylists = useRef(playlists);
	shownPlaylists.current = playlists;
	useEffect(() => {
		const now = Date.now();
		notificationActions.setLocal(
			enabled
				? [
						...tradeNotifications(board, now),
						...partyNotifications(status, shownPlaylists.current, now),
					]
				: [],
			enabled && status !== null
		);
	}, [enabled, board, status]);

	// An invite to a live trade that was answered or withdrawn: its card goes.
	const lastBoard = useRef(board);
	useEffect(() => {
		notificationActions.endInvites(endedInvites(lastBoard.current, board));
		lastBoard.current = board;
	}, [board]);

	// Who joined or left the party since the last answer.
	const lastStatus = useRef(status);
	useEffect(() => {
		if (enabled) {
			notificationActions.addEvents(
				partyChanges(lastStatus.current, status, Date.now())
			);
		}
		lastStatus.current = status;
	}, [enabled, status]);

	const latest = useRef({ party, refreshTrades: trades.refresh });
	latest.current = { party, refreshTrades: trades.refresh };

	useEffect(() => {
		current = (item, action, navigate) => {
			const open = (fallback: string | null = null) => {
				notificationActions.markRead([item.id]);
				notificationActions.closeCard(item.id);
				followLink(item.link ?? fallback, navigate);
			};
			const { data, kind } = item;
			const { party: liveParty, refreshTrades } = latest.current;
			if (action === "dismiss") {
				notificationActions.dismiss([item.id]);
				return;
			}
			if (action === "open" || action === "view") {
				open(kind.startsWith("trade_") ? TRADE_LINK : null);
				return;
			}
			const accept = action === "accept";
			if (kind === "party_invite" && data.partyId) {
				const partyId = data.partyId;
				notificationActions.markRead([item.id]);
				void (
					accept ? liveParty.join({ partyId }) : liveParty.decline(partyId)
				).then((done) => {
					if (done) {
						notificationActions.dismiss([item.id]);
					}
				});
				return;
			}
			if (kind === "queue_ready") {
				if (!accept) {
					// "Later": the card goes, the match stays in the list.
					notificationActions.closeCard(item.id);
					return;
				}
				const address =
					data.connectAddress ??
					liveParty.status?.queue?.match?.connectAddress ??
					null;
				notificationActions.markRead([item.id]);
				notificationActions.closeCard(item.id);
				if (address) {
					playSound("join");
					window.location.href = `steam://connect/${address}`;
				}
				return;
			}
			if (kind === "trade_invite") {
				const tradeId = data.inviteId ?? data.tradeId;
				if (accept) {
					if (tradeId) {
						askForCounter(tradeId);
					}
					open(TRADE_LINK);
				} else if (tradeId) {
					notificationActions.endInvites([tradeId]);
					void leaveLiveTrade(tradeId)
						.catch(() => undefined)
						.then(refreshTrades);
				}
				return;
			}
			// Anything else: accept opens it, decline puts it away.
			if (accept) {
				open();
			} else {
				notificationActions.dismiss([item.id]);
			}
		};
		return () => {
			current = null;
		};
	}, []);

	return enabled ? (
		<NotificationCards
			lead={lead}
			onAction={(item, action) =>
				runNotificationAction(item, action, (path) =>
					router.push(path as Route)
				)
			}
		/>
	) : null;
}
