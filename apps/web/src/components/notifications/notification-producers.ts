// Notices the site makes itself, from the polls it already runs (trades and
// the party), until the API sends the same ones. Each names the offer, invite,
// party or match in `data`, so the API's copy replaces it (see
// `mergeNotifications`). No markup and no requests live here.

import type {
	NotificationAction,
	NotificationKind,
	PartyStatus,
	PlaylistState,
	RenownNotification,
	TradeBoard,
} from "@renown/game-data";
import {
	BIG_SQUAD_MODIFIER,
	HANDOVER_NOTICE_MS,
	handoverText,
	PLAY_PATH,
	teamSize,
} from "@renown/game-data";

import { aotSideText } from "../aot-words";
import { findPickEntry, pickGroups } from "../mission-pick";
import { mapThumbnail } from "../playlist-data";
import { LOCAL_ID_PREFIX, POP_FRESH_MS } from "./notification-view";

/** Where the trading post is: Items, on its trade page. */
export const TRADE_LINK = "/items#trade";
/** Where a party notice leads: Play, the lobby with your party on the deck. */
export const PARTY_LINK = PLAY_PATH;

function local(
	kind: NotificationKind,
	key: string,
	fields: Partial<RenownNotification> &
		Pick<RenownNotification, "body" | "createdAt" | "title">
): RenownNotification {
	return {
		actions: [],
		data: {},
		expiresAt: null,
		icon: null,
		link: null,
		readAt: null,
		...fields,
		id: `${LOCAL_ID_PREFIX}${kind}:${key}`,
		kind,
	};
}

const VIEW_OFFER: NotificationAction[] = [{ id: "view", label: "View offer" }];
const ACCEPT_DECLINE: NotificationAction[] = [
	{ id: "accept", label: "Accept" },
	{ id: "decline", label: "Decline" },
];

/** New offers to you, live trade invites, and how your own offers ended. */
export function tradeNotifications(
	board: TradeBoard | null,
	now: number
): RenownNotification[] {
	if (!board) {
		return [];
	}
	const at = new Date(now).toISOString();
	const offers = board.offers.flatMap((offer): RenownNotification[] => {
		const who = offer.partner.displayName;
		if (offer.incoming && offer.status === "open") {
			const counter = offer.counterOf !== null;
			return [
				local(counter ? "trade_countered" : "trade_offer", offer.id, {
					actions: VIEW_OFFER,
					body: counter
						? `${who} answered your offer with one of their own.`
						: `${who} sent you a trade offer${offer.message ? `: "${offer.message}"` : "."}`,
					createdAt: offer.createdAt,
					data: { offerId: offer.id },
					expiresAt: offer.expiresAt,
					icon: offer.partner.avatarUrl,
					link: TRADE_LINK,
					title: counter ? "Counter offer" : "You have a new trade offer",
				}),
			];
		}
		// Your own offer was answered lately.
		const closed = offer.closedAt ? Date.parse(offer.closedAt) : Number.NaN;
		if (
			!offer.incoming &&
			(offer.status === "accepted" || offer.status === "declined") &&
			now - closed <= POP_FRESH_MS
		) {
			const accepted = offer.status === "accepted";
			return [
				local(accepted ? "trade_accepted" : "trade_declined", offer.id, {
					body: accepted
						? `${who} accepted your offer. The items are in your backpack.`
						: `${who} turned down your offer.`,
					createdAt: offer.closedAt ?? at,
					data: { offerId: offer.id },
					icon: offer.partner.avatarUrl,
					link: TRADE_LINK,
					title: accepted ? "Trade accepted" : "Trade declined",
				}),
			];
		}
		return [];
	});
	const invites = board.invites.map((invite) =>
		local("trade_invite", invite.id, {
			actions: ACCEPT_DECLINE,
			body: `${invite.partner.displayName} wants to trade live.`,
			createdAt: at,
			data: { inviteId: invite.id, tradeId: invite.id },
			expiresAt: invite.expiresAt,
			icon: invite.partner.avatarUrl,
			link: TRADE_LINK,
			title: "Trade request",
		})
	);
	return [...invites, ...offers];
}

/**
 * Live trade invites that are over since the last board: the merc went to the
 * counter or said no, the other merc withdrew it, or its time ran out.
 */
export function endedInvites(
	before: TradeBoard | null,
	board: TradeBoard | null
): string[] {
	if (!board) {
		return [];
	}
	const open = new Set(board.invites.map((invite) => invite.id));
	const ended = (before?.invites ?? [])
		.map((invite) => invite.id)
		.filter((id) => !open.has(id));
	return board.liveId ? [...ended, board.liveId] : ended;
}

/** The match the queue found, told the way the old "match found" plate did. */
function readyNotice(
	status: PartyStatus,
	playlists: readonly PlaylistState[],
	at: string
): RenownNotification | null {
	const queue = status.queue;
	const match = queue?.match ?? null;
	const address =
		queue?.stage === "ready" ? (match?.connectAddress ?? null) : null;
	if (!(match && address)) {
		return null;
	}
	const state = playlists.find((candidate) =>
		match.entryId?.startsWith(`${candidate.playlist.id}:`)
	);
	const entry = findPickEntry(pickGroups(playlists), match.entryId);
	const modifiers = state?.current.modifiers ?? [];
	const squad =
		state && !state.playlist.dropIn && modifiers.includes(BIG_SQUAD_MODIFIER)
			? teamSize({ maxPlayers: state.playlist.maxPlayers, modifiers })
			: null;
	const lines = [
		entry?.title ?? null,
		entry?.aotSide ? aotSideText(entry.aotSide) : null,
		squad ? `Big Squad, ${squad} mercs` : null,
	].filter(Boolean);
	return local("queue_ready", address, {
		actions: [
			{ id: "accept", label: "Join" },
			{ id: "decline", label: "Later" },
		],
		body:
			lines.length > 0 ? lines.join(" · ") : "Slots are held for your party.",
		createdAt: at,
		data: {
			connectAddress: address,
			matchId: match.serverId,
			...(match.location ? { location: match.location } : {}),
			...(match.pingUrl ? { pingUrl: match.pingUrl } : {}),
		},
		expiresAt: match.expiresAt,
		icon: mapThumbnail(entry?.mapId ?? undefined),
		title: "Your match is ready!",
	});
}

/** A new party leader, while it is news (game-data party-lead.ts). */
function leaderNotice(status: PartyStatus): RenownNotification | null {
	const { party } = status;
	const handover = party?.handover;
	if (!(party && handover)) {
		return null;
	}
	const { body, title } = handoverText(handover, status.me.steamId);
	const at = Date.parse(handover.at);
	return local("party_leader", `${party.id}:${handover.at}`, {
		body,
		createdAt: handover.at,
		data: { partyId: party.id, steamId: handover.to.steamId },
		expiresAt: Number.isNaN(at)
			? null
			: new Date(at + HANDOVER_NOTICE_MS).toISOString(),
		icon:
			party.members.find((member) => member.steamId === handover.to.steamId)
				?.image ?? null,
		link: PARTY_LINK,
		title,
	});
}

/** Invites to other parties, a match that is ready, and a new leader. */
export function partyNotifications(
	status: PartyStatus | null,
	playlists: readonly PlaylistState[],
	now: number
): RenownNotification[] {
	if (!status) {
		return [];
	}
	const at = new Date(now).toISOString();
	const invites = status.invites.map((invite) =>
		local("party_invite", invite.partyId, {
			actions: ACCEPT_DECLINE,
			body: `${invite.from.displayName} invited you to their party. ${invite.members} merc${invite.members === 1 ? "" : "s"} in it now.`,
			createdAt: at,
			data: { partyId: invite.partyId, steamId: invite.from.steamId },
			icon: invite.from.image,
			link: PARTY_LINK,
			title: "Party invite",
		})
	);
	const ready = readyNotice(status, playlists, at);
	const leader = leaderNotice(status);
	return [...(ready ? [ready] : []), ...invites, ...(leader ? [leader] : [])];
}

/**
 * Who came and went since the last party answer. These are moments, not
 * states, so the caller keeps them.
 */
export function partyChanges(
	previous: PartyStatus | null,
	next: PartyStatus | null,
	now: number
): RenownNotification[] {
	const before = previous?.party;
	const after = next?.party;
	if (!(before && after && before.id === after.id)) {
		return [];
	}
	const at = new Date(now).toISOString();
	const was = new Map(before.members.map((member) => [member.steamId, member]));
	const is = new Map(after.members.map((member) => [member.steamId, member]));
	const joined = after.members
		.filter((member) => !(member.you || was.has(member.steamId)))
		.map((member) =>
			local("party_joined", `${after.id}:${member.steamId}:${now}`, {
				body: `${member.displayName} joined your party.`,
				createdAt: at,
				data: { partyId: after.id, steamId: member.steamId },
				icon: member.image,
				link: PARTY_LINK,
				title: "Party",
			})
		);
	const left = before.members
		.filter((member) => !(member.you || is.has(member.steamId)))
		.map((member) =>
			local("party_left", `${after.id}:${member.steamId}:${now}`, {
				body: `${member.displayName} left your party.`,
				createdAt: at,
				data: { partyId: after.id, steamId: member.steamId },
				icon: member.image,
				link: PARTY_LINK,
				title: "Party",
			})
		);
	return [...joined, ...left];
}
