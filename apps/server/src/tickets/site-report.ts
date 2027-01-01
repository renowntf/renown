import { createHash } from "node:crypto";
import type { Db } from "mongodb";

import { inTurn } from "../lib/in-turn";
import { isDuplicateKey } from "../lib/mongo-once";
import { publishTicket } from "./ticket-events";
import { body, type StoredTicket } from "./ticket-model";
import {
	addPlayerMessage,
	insertMessage,
	tellStaff,
	TICKETS,
} from "./ticket-store";

// A report from the site's form has the sender's own id, one for each draft.
// Sent again after a lost answer, it is the same report and the same ticket.

export interface SentReport {
	/** Pages from before the id send none: each send is a report. */
	id?: string;
	text: string;
	userId: string | null;
}

/** The ticket a report already has. Words changed since it was stored are
 * added to it. */
async function storedReport(
	db: Db,
	{ id, text, userId }: SentReport & { id: string },
	now: number
): Promise<StoredTicket | null> {
	const ticket = await db
		.collection<StoredTicket>(TICKETS)
		.findOne({ sentId: id, userId });
	if (!ticket) {
		return null;
	}
	// Stores the first message when the send before stopped at the ticket.
	const first = await insertMessage(db, ticket._id, {
		at: ticket.createdAt,
		author: "player",
		id,
		text,
	});
	if (!first.isRepeat) {
		publishTicket(ticket);
		await tellStaff(db, ticket, "new", now);
	} else if (first.message.text !== body(text)) {
		const words = createHash("sha256").update(body(text)).digest("hex");
		const again = `${id}-${words.slice(0, 16)}`;
		await addPlayerMessage(db, ticket, text, [], now, again);
	}
	return ticket;
}

/** Runs `open` for a new report, or gives the ticket a repeated one has. */
export async function reportOnce(
	db: Db,
	sent: SentReport,
	now: number,
	open: () => Promise<StoredTicket>
): Promise<StoredTicket> {
	const { id } = sent;
	if (!id) {
		return await open();
	}
	const report = { ...sent, id };
	return await inTurn(`report:${sent.userId}:${id}`, async () => {
		const before = await storedReport(db, report, now);
		if (before) {
			return before;
		}
		try {
			return await open();
		} catch (error) {
			// Another API process stored it in the meantime.
			const other = isDuplicateKey(error)
				? await storedReport(db, report, now)
				: null;
			if (!other) {
				throw error;
			}
			return other;
		}
	});
}
