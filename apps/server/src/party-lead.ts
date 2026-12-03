import {
	LEADER_IDLE_MS,
	PARTY_MAX_WANTS,
	type PartyHandoverReason,
} from "@renown/game-data";

import {
	handoverRecord,
	MEMBER_AWAY_MS,
	type StoredParty,
	type StoredPartyMember,
} from "./party-rules";

// Who leads a party, as pure functions (rules in game-data party-lead.ts):
// a leader who is away while the party waits hands the lead on, and members
// suggest missions to the leader. Nothing here reads the database or the
// clock.

/** When the member last did something on the site. */
export function lastActive(
	member: Pick<StoredPartyMember, "activeAt" | "seenAt">
): number {
	return (member.activeAt ?? member.seenAt).getTime();
}

/** True when the member's browser asks and its player is at the keys. */
function isHere(member: StoredPartyMember, now: number): boolean {
	return (
		now - member.seenAt.getTime() < MEMBER_AWAY_MS &&
		now - lastActive(member) < LEADER_IDLE_MS
	);
}

/**
 * The member the lead passes to because the leader did nothing for
 * LEADER_IDLE_MS: the longest-standing member who is here. Undefined while
 * the leader is active or nobody else is here. The caller checks that the
 * party is not in the queue: a handover stops it.
 */
export function idleLeadSuccessor(
	party: StoredParty,
	now: number
): StoredPartyMember | undefined {
	const leader = party.members.find(
		(member) => member.steamId === party.leaderId
	);
	if (!leader || now - lastActive(leader) < LEADER_IDLE_MS) {
		return;
	}
	return party.members
		.filter((member) => member !== leader && isHere(member, now))
		.sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime())[0];
}

/** The party led by `to`, with the change recorded for the members. */
export function withLeader(
	party: StoredParty,
	to: Pick<StoredPartyMember, "displayName" | "steamId">,
	reason: PartyHandoverReason,
	now: number
): StoredParty {
	if (to.steamId === party.leaderId) {
		return party;
	}
	const from = party.members.find(
		(member) => member.steamId === party.leaderId
	);
	return {
		...party,
		handover: from
			? handoverRecord(from, to, reason, now)
			: (party.handover ?? null),
		leaderId: to.steamId,
	};
}

export type WantResult =
	| { ok: true; party: StoredParty }
	| { message: string; ok: false; status: number };

/**
 * The party after a member suggested a mission (`on`) or took it back.
 * `available` is every entry that can be queued now: a suggestion that left
 * the rotation is dropped, so it never holds a place.
 */
export function withWant(
	party: StoredParty,
	steamId: string,
	entryId: string,
	on: boolean,
	available: readonly string[]
): WantResult {
	const member = party.members.find((entry) => entry.steamId === steamId);
	if (!member) {
		return { message: "You are not in this party", ok: false, status: 404 };
	}
	if (on && !available.includes(entryId)) {
		return {
			message: "That mission is not in rotation now",
			ok: false,
			status: 404,
		};
	}
	const current = (member.wants ?? []).filter((id) => available.includes(id));
	let wants = current.filter((id) => id !== entryId);
	if (on) {
		wants = current.includes(entryId) ? current : [...current, entryId];
	}
	if (wants.length > PARTY_MAX_WANTS) {
		return {
			message: `You can suggest ${PARTY_MAX_WANTS} missions at a time. Take one back first.`,
			ok: false,
			status: 409,
		};
	}
	return {
		ok: true,
		party: {
			...party,
			members: party.members.map((entry) =>
				entry === member ? { ...entry, wants } : entry
			),
		},
	};
}
