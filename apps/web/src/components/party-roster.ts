// The party as the party bar shows it: its members (a player on their own is
// a party of one), who leads, how often to ask again, the places of the bar
// and the invite link.

import type {
	PartyMember,
	PartyPending,
	PartyStatus,
	QueueSelection,
} from "@renown/game-data";
import {
	ANY_MISSION,
	BIG_SQUAD_TEAM_SIZE,
	PARTY_MAX_INVITES,
	PARTY_MAX_MEMBERS,
	STOCK_TEAM_SIZE,
} from "@renown/game-data";

/** The members, with a player on their own as a party of one. */
export function partyMembers(status: PartyStatus): readonly PartyMember[] {
	if (status.party) {
		return status.party.members;
	}
	return [
		{
			// A player with no party has no party answer to read it from.
			arrivedAt: null,
			away: false,
			cleared: status.me.cleared,
			displayName: status.me.displayName,
			image: status.me.image,
			leader: true,
			playerClass: status.me.playerClass ?? null,
			steamId: status.me.steamId,
			wants: [],
			you: true,
		},
	];
}

/** True when this player decides for the party: its leader, or on their own. */
export function isPartyLeader(status: PartyStatus): boolean {
	return partyMembers(status).some((member) => member.you && member.leader);
}

export function partySelection(status: PartyStatus): QueueSelection {
	return status.party?.selection ?? ANY_MISSION;
}

/** Polling: fast while something is going on that others can change. */
export const PARTY_POLL_BUSY_MS = 4000;
export const PARTY_POLL_IDLE_MS = 15_000;
/** A hidden tab of a merc in a party, so the party knows they are here. */
export const PARTY_POLL_HIDDEN_MS = 30_000;

export function partyPollDelay(status: PartyStatus | null): number {
	if (!status) {
		return PARTY_POLL_IDLE_MS;
	}
	const busy =
		(status.party?.members.length ?? 1) > 1 ||
		(status.party?.pending.length ?? 0) > 0 ||
		(status.party?.requests?.length ?? 0) > 0 ||
		status.invites.length > 0 ||
		status.queue !== null;
	return busy ? PARTY_POLL_BUSY_MS : PARTY_POLL_IDLE_MS;
}

export type PartySlot =
	| { kind: "member"; member: PartyMember }
	| { kind: "pending"; pending: PartyPending }
	| { kind: "empty"; index: number };

/**
 * How many places the party has: the team of what it queues for, as the API
 * counts it (party-size.ts of game-data), never fewer than its members. An
 * API without that count: a stock team of six, or a Big Squad's ten once the
 * six are taken by members and invites.
 */
export function partySeats(status: PartyStatus): number {
	const members = partyMembers(status).length;
	if (status.capacity) {
		return Math.max(status.capacity.seats, members);
	}
	const taken = members + (status.party?.pending.length ?? 0);
	return taken >= STOCK_TEAM_SIZE ? BIG_SQUAD_TEAM_SIZE : STOCK_TEAM_SIZE;
}

/**
 * The places of the party bar: members, then invites not answered yet,
 * then empty places. `hiddenInvites` counts invites with no place left.
 */
export function partySlots(status: PartyStatus): {
	hiddenInvites: number;
	seats: number;
	slots: readonly PartySlot[];
} {
	const seats = partySeats(status);
	const slots: PartySlot[] = partyMembers(status)
		.slice(0, seats)
		.map((member) => ({ kind: "member", member }));
	const pending = status.party?.pending ?? [];
	const room = Math.max(0, seats - slots.length);
	for (const invite of pending.slice(0, room)) {
		slots.push({ kind: "pending", pending: invite });
	}
	while (slots.length < seats) {
		slots.push({ index: slots.length, kind: "empty" });
	}
	return { hiddenInvites: Math.max(0, pending.length - room), seats, slots };
}

/** True when no more mercs can be invited. */
export function partyFull(status: PartyStatus): boolean {
	const members = partyMembers(status).length;
	const pending = status.party?.pending.length ?? 0;
	const seats = status.capacity?.seats ?? PARTY_MAX_MEMBERS;
	return members >= seats || pending >= PARTY_MAX_INVITES;
}

/** The invite link of a party, on this site. */
export function partyInviteUrl(code: string, origin: string): string {
	return `${origin}/play?party=${encodeURIComponent(code)}`;
}

const CODE_PATTERN = /^[A-Za-z0-9_-]{3,64}$/;

/** The party code of an invite link, from `location.search`, or null. */
export function partyCodeFromSearch(search: string): string | null {
	const code = new URLSearchParams(search).get("party")?.trim() ?? "";
	return CODE_PATTERN.test(code) ? code : null;
}

/** A party code as the API makes them: 8 letters and digits, no I, O, 0 or 1
 * (party-rules.ts of the API). */
const TYPED_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{8}$/;
const CODE_SPACING = /[\s-]/g;
const LINK_MARK = /party=|^https?:\/\/|\//i;

/**
 * The party code in what a player typed or pasted: a code ("p2rw d9ta" is
 * P2RWD9TA, as the API reads it) or a whole invite link. Null when it holds
 * none.
 */
export function partyCodeFromInput(text: string): string | null {
	const typed = text.trim();
	if (!typed) {
		return null;
	}
	if (LINK_MARK.test(typed)) {
		try {
			const url = new URL(typed, "https://renown.tf");
			const code = url.searchParams.get("party");
			return code ? partyCodeFromInput(code) : null;
		} catch {
			return null;
		}
	}
	const code = typed.replace(CODE_SPACING, "").toUpperCase();
	return TYPED_CODE_PATTERN.test(code) ? code : null;
}

/** `location.search` without the party code, for `history.replaceState`. */
export function searchWithoutParty(search: string): string {
	const params = new URLSearchParams(search);
	params.delete("party");
	const rest = params.toString();
	return rest ? `?${rest}` : "";
}
