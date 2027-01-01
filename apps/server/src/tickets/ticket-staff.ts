import type { Db } from "mongodb";

import { notifyDb } from "../notification-store";
import { staffToTell } from "../staff-store";
import type { StoredTicket } from "./ticket-model";

// What owners and admins get in the bell and in their browser when a player
// waits for them: a new ticket, or a message on one. ticket-store.ts says
// when, at most once an hour for each ticket until staff answer.

/** What happened on the ticket. */
export type TicketNews = "message" | "new";

const TITLES: Record<TicketNews, string> = {
	message: "New message on ticket",
	new: "New ticket",
};

/** Tells every owner and admin, but not the player who wrote it. */
export async function notifyStaffOfTicket(
	db: Db,
	ticket: StoredTicket,
	news: TicketNews,
	now: Date
): Promise<void> {
	for (const steamId of await staffToTell(db)) {
		if (steamId === ticket.steamId) {
			continue;
		}
		await notifyDb(
			db,
			steamId,
			{
				body: ticket.subject,
				dedupeKey: `ticket-staff-${ticket._id}-${now.getTime()}`,
				kind: "announcement",
				link: `/admin/support/${ticket._id}`,
				pushBody: "Open the ticket to read it.",
				title: `${TITLES[news]} #${ticket._id}`,
			},
			now
		);
	}
}
