import type { QueueTicket } from "@renown/game-data";

import type { PartyAvailability } from "../party-state";

/**
 * The ticket TF2 may open for by itself (useAutoConnect, ticket-action.tsx):
 * only one of the queue without parties. A party's match waits for Join Now
 * (queue-action.tsx), and a page loaded in the middle of its search is told
 * about the same ticket. Until the party was asked for, it may be a party's.
 */
export function soloTicket(
	availability: PartyAvailability,
	ticket: QueueTicket | null
): QueueTicket | null {
	return availability === "loading" || availability === "ready" ? null : ticket;
}
