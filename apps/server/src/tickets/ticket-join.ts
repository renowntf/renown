import type { Db } from "mongodb";

import type { StoredTicket } from "./ticket-model";

// A ticket sent without Steam belongs to a site account (ticket-store.ts).
// When that account is joined to its owner's Steam account and removed, its
// tickets and support chats go to the account that stays.

// ticket-store.ts names this collection too, but loads the event bus and push.
const TICKETS = "renown_tickets";

/** Gives the tickets of a removed account to the staying one; safe to repeat. */
export async function joinTickets(
	db: Db,
	join: { fromUserId: string; intoUserId: string }
): Promise<void> {
	const tickets = db.collection<StoredTicket>(TICKETS);
	const old = await tickets.find({ userId: join.fromUserId }).toArray();
	for (const ticket of old) {
		await tickets.updateOne(
			{ _id: ticket._id },
			{ $set: { userId: join.intoUserId } }
		);
	}
}
