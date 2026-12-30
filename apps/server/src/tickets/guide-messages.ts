import type { Db } from "mongodb";

import type { GuideReply } from "../guide/guide-answer";
import { publishTicket } from "./ticket-events";
import type { StoredTicket } from "./ticket-model";
import { countMessage, insertMessage, TICKETS } from "./ticket-store";

// The guide's own lines in a support chat (guide/guide-answer.ts). While
// `assistant` is true on a ticket, the newest word is the guide's and nobody
// asked for a person: only then it answers the next message. Every other
// change of the ticket sets it false (ticket-store.ts), so when in doubt the
// guide is quiet and staff answer. It never sends a notification.

/** The guide's reply right after the message it is for, stored once. */
export async function addGuideReply(
	db: Db,
	ticket: StoredTicket,
	reply: GuideReply,
	messageId: string,
	now: number
): Promise<void> {
	const saved = await insertMessage(db, ticket._id, {
		at: new Date(now + 1),
		author: "assistant",
		guide: reply.guide,
		id: `${messageId}-guide`,
		text: reply.text,
	});
	if (await countMessage(db, ticket, saved, "open", reply.stays)) {
		publishTicket(ticket);
	}
}

const ASKED =
	"You asked for a person. Staff have this chat now and answer when they are around.";

/** The player wants a person: the guide says so once and is quiet. */
export async function handOverToStaff(
	db: Db,
	ticket: StoredTicket,
	now: number
): Promise<void> {
	const taken = await db
		.collection<StoredTicket>(TICKETS)
		.updateOne(
			{ _id: ticket._id, assistant: true },
			{ $set: { assistant: false } }
		);
	if (taken.modifiedCount === 0) {
		return;
	}
	const saved = await insertMessage(db, ticket._id, {
		at: new Date(now),
		author: "assistant",
		text: ASKED,
	});
	await countMessage(db, ticket, saved, "open");
	publishTicket(ticket);
}
