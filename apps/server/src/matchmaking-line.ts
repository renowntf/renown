import {
	PARTY_WAIT_MS,
	type StoredQueueTicket,
	TICKET_IDLE_MS,
} from "./matchmaking-model";

// Who stands in line, by when their browser last asked about the ticket. A
// ticket nobody asked about for TICKET_IDLE_MS is passed over. In a party
// that would split the team: a member's browser that was slow or offline for
// a moment, and the others play without them (#788). So a party waits for
// such a member, up to PARTY_WAIT_MS after their last ask. It does not wait
// for one who closed the page. A browser that asks only once a minute, as a
// tab hidden for minutes does, is never early: its merc has their place
// between two asks, and nobody waits.

type Asked = Pick<
	StoredQueueTicket,
	"closedAt" | "partyId" | "seenAt" | "slow"
>;

function silence(ticket: Asked, now: number): number {
	return now - ticket.seenAt.getTime();
}

/** A party member who missed an ask or two, and who may still be there. */
function isLate(ticket: Asked, now: number): boolean {
	const silent = silence(ticket, now);
	return (
		Boolean(ticket.partyId) &&
		!ticket.closedAt &&
		silent > TICKET_IDLE_MS &&
		silent <= PARTY_WAIT_MS
	);
}

/** Whether the party waits for this member before it takes slots. */
export function isAwaited(ticket: Asked, now: number): boolean {
	return isLate(ticket, now) && !ticket.slow;
}

/**
 * The tickets in line, in the order they came: the ones whose browser asked
 * lately, and the late members of a party somebody else still waits in.
 */
export function ticketsInLine<Ticket extends Asked>(
	tickets: readonly Ticket[],
	now: number
): Ticket[] {
	const isHere = (ticket: Ticket) =>
		silence(ticket, now) <= TICKET_IDLE_MS ||
		(isLate(ticket, now) && Boolean(ticket.slow));
	const waiting = new Set(
		tickets.filter(isHere).flatMap((ticket) => ticket.partyId || [])
	);
	return tickets.filter(
		(ticket) =>
			isHere(ticket) ||
			(isLate(ticket, now) && waiting.has(ticket.partyId ?? ""))
	);
}
