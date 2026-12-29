import { TICKET_EVENT, type TicketEventData } from "@renown/game-data";

import { publishEvent } from "../events";
import { supportTopicsOf } from "../events/support-topics";
import type { StoredTicket } from "./ticket-model";

// A ticket changed: its player's open pages and the control room read it
// again at once. The event carries the number only. The read that follows
// checks whose ticket it is, so no message can reach a wrong stream.

/** The control room's topic: every ticket, for admins only. */
const STAFF_TOPIC = "tickets";

export function publishTicket(
	ticket: Pick<StoredTicket, "_id" | "steamId" | "userId">
): void {
	const data: TicketEventData = { number: ticket._id };
	for (const topic of [...supportTopicsOf(ticket), STAFF_TOPIC]) {
		publishEvent(topic, TICKET_EVENT, data);
	}
}
