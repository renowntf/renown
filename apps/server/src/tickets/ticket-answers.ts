import type { Db } from "mongodb";

import { linkedSteamIdOf } from "../discord/link-store";
import { notifyDb } from "../notification-store";
import { findSteamIdForUserDb } from "../steam-account";
import { publishTicket } from "./ticket-events";
import type {
	StoredTicket,
	StoredTicketMessage,
	TicketStatus,
} from "./ticket-model";
import { enqueueTicketNotice } from "./ticket-outbox";
import {
	countMessage,
	insertMessage,
	readTicket,
	TICKET_MESSAGES,
	TICKETS,
} from "./ticket-store";

// What staff do with a ticket: answer it, close it, open it again. An answer
// and a close also queue a notice for the bot the player wrote to
// (ticket-outbox.ts) and a notification on the site.

/** Their Steam id: Steam or Discord may be linked since they wrote. */
async function steamIdOf(db: Db, ticket: StoredTicket): Promise<string | null> {
	return (
		ticket.steamId ??
		(ticket.userId ? await findSteamIdForUserDb(db, ticket.userId) : null) ??
		(ticket.discordUserId
			? await linkedSteamIdOf(db, ticket.discordUserId)
			: null)
	);
}

type NoticeKind = "reply" | "reply-closed" | "closed";

function noticeText(number: number, kind: NoticeKind, text: string) {
	if (kind === "closed") {
		return `Ticket #${number} was closed by Renown staff.`;
	}
	const closed = kind === "reply-closed" ? " and closed it" : "";
	return `Renown staff answered ticket #${number}${closed}:\n\n${text}`;
}

/**
 * Tells the player: on the site, and where they wrote when that was a bot.
 * Told again of the same answer (a retry), both keep the one they have.
 */
async function tellPlayer(
	db: Db,
	ticket: StoredTicket,
	kind: NoticeKind,
	text: string,
	siteUrl: string,
	at: Date,
	noticeId: string
): Promise<void> {
	const link = `/account/tickets/${ticket._id}`;
	const steamId = await steamIdOf(db, ticket);
	if (steamId) {
		await notifyDb(
			db,
			steamId,
			{
				body: kind === "closed" ? "It was closed." : text.slice(0, 180),
				dedupeKey: `ticket-${ticket._id}-${at.getTime()}`,
				kind: "announcement",
				link,
				pushBody:
					kind === "closed" ? undefined : "Open the ticket to read the answer.",
				title:
					kind === "closed"
						? `Ticket #${ticket._id} closed`
						: `Staff answered ticket #${ticket._id}`,
			},
			at
		);
	}
	const to =
		ticket.source === "discord"
			? ticket.discordUserId
			: ticket.source === "steam"
				? ticket.steamId
				: null;
	if (to && (ticket.source === "discord" || ticket.source === "steam")) {
		await enqueueTicketNotice(db, {
			channel: ticket.source,
			id: noticeId,
			link: `${siteUrl.replace(/\/+$/, "")}${link}`,
			text: noticeText(ticket._id, kind, text),
			ticket: ticket._id,
			to,
			at,
		});
	}
}

/** Opens a ticket staff just closed again when its player wrote after `seen`,
 * the last message the staff member had in front of them. */
async function openIfUnread(db: Db, number: number, seen: Date): Promise<void> {
	const unread = await db
		.collection<StoredTicketMessage>(TICKET_MESSAGES)
		.findOne({ at: { $gt: seen }, author: "player", ticket: number });
	if (unread) {
		await db
			.collection<StoredTicket>(TICKETS)
			.updateOne(
				{ _id: number, status: "closed" },
				{ $set: { closedAt: null, status: "open" } }
			);
	}
}

/** Tells the open pages of a staff change, and gives the stored status. */
async function publishChange(
	db: Db,
	ticket: StoredTicket
): Promise<TicketStatus | undefined> {
	publishTicket({ ...ticket, steamId: await steamIdOf(db, ticket) });
	return (await readTicket(db, ticket._id))?.status;
}

/**
 * Staff answer: the ticket is answered (or closed), and the player is told.
 * The same answer sent again gives the ticket the status asked for now, as
 * long as nothing else changed it in between.
 */
export async function addStaffMessage(
	db: Db,
	ticket: StoredTicket,
	input: {
		close: boolean;
		id?: string;
		/** When the last player message on the staff member's page was sent. */
		seen?: Date;
		staffName: string;
		text: string;
	},
	siteUrl: string,
	now: number
): Promise<{ message: StoredTicketMessage; status: TicketStatus }> {
	const saved = await insertMessage(db, ticket._id, {
		at: new Date(now),
		author: "staff",
		authorName: input.staffName,
		id: input.id,
		text: input.text,
	});
	const { message } = saved;
	const asked: TicketStatus = input.close ? "closed" : "answered";
	const isCounted = await countMessage(db, ticket, saved, asked);
	const isChanged =
		isCounted || (await setRepeated(db, ticket, message.at, asked, now));
	if (isChanged && input.close) {
		await openIfUnread(db, ticket._id, input.seen ?? ticket.updatedAt);
	}
	const status =
		(isChanged
			? await publishChange(db, ticket)
			: (await readTicket(db, ticket._id))?.status) ?? asked;
	const tell = (kind: NoticeKind, at: Date, noticeId: string) =>
		tellPlayer(db, ticket, kind, message.text, siteUrl, at, noticeId);
	const isClosed = input.close && status === "closed";
	if (!isCounted && isChanged && isClosed) {
		// The answer is with the player since the first send, without the close.
		await tell("reply", message.at, message._id);
		await tell("closed", new Date(now), `${ticket._id}-closed-${now}`);
	} else {
		const kind = isClosed ? "reply-closed" : "reply";
		await tell(kind, message.at, message._id);
	}
	return { message, status };
}

/** The status a repeated answer asks for. False when it is there already, or
 * when a later message or change has the last word. */
async function setRepeated(
	db: Db,
	ticket: StoredTicket,
	at: Date,
	status: TicketStatus,
	now: number
): Promise<boolean> {
	const result = await db.collection<StoredTicket>(TICKETS).updateOne(
		{ _id: ticket._id, status: { $ne: status }, updatedAt: at },
		{
			$set: { closedAt: status === "closed" ? new Date(now) : null, status },
		}
	);
	return result.matchedCount > 0;
}

/** Staff close or reopen a ticket without a message. Answers the status as it
 * is stored. */
export async function setTicketStatus(
	db: Db,
	ticket: StoredTicket,
	change: { seen?: Date; status: TicketStatus },
	siteUrl: string,
	now: number
): Promise<TicketStatus> {
	const at = new Date(now);
	const isClosing = change.status === "closed";
	await db.collection<StoredTicket>(TICKETS).updateOne(
		{ _id: ticket._id },
		{
			$set: {
				assistant: false,
				closedAt: isClosing ? at : null,
				staffToldAt: null,
				status: change.status,
				updatedAt: at,
			},
		}
	);
	if (isClosing) {
		await openIfUnread(db, ticket._id, change.seen ?? ticket.updatedAt);
	}
	const status = (await publishChange(db, ticket)) ?? change.status;
	if (status === "closed" && ticket.status !== "closed") {
		const noticeId = `${ticket._id}-closed-${at.getTime()}`;
		await tellPlayer(db, ticket, "closed", "", siteUrl, at, noticeId);
	}
	return status;
}
