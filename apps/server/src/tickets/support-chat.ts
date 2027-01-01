import { SUPPORT_CHAT_CATEGORY } from "@renown/game-data";
import type { Db } from "mongodb";

import { guideReply } from "../guide/guide-answer";
import { inTurn } from "../lib/in-turn";
import { addGuideReply, handOverToStaff } from "./guide-messages";
import type { StoredTicket, StoredTicketMessage } from "./ticket-model";
import { listOwnTickets, type TicketOwner } from "./ticket-reads";
import {
	readMessages,
	storePlayerMessage,
	storeTicket,
	tellStaff,
} from "./ticket-store";

// "Chat with support" is a ticket shown live, never a second store. A
// player's chat is their newest site ticket of the category "chat": the first
// message opens it, the next ones go on in it, and staff answer it in the
// control room like any other ticket. A closed chat opens again with a new
// message for a week; after that the next message starts a new one, and the
// old one stays in the player's tickets.
//
// The player guide answers a new chat first (guide/guide-answer.ts), and goes
// on until it finds nothing, staff write, or the player asks for a person.
// Staff are told of a chat only once it is theirs to answer.

const REOPEN_MS = 7 * 24 * 60 * 60_000;

/** The chat a new message goes to, or null when it would start one. */
export async function currentChat(
	db: Db,
	owner: TicketOwner,
	now: number
): Promise<StoredTicket | null> {
	const {
		tickets: [newest],
	} = await listOwnTickets(db, owner, {
		only: { category: SUPPORT_CHAT_CATEGORY, source: "site" },
	});
	const isOver =
		newest?.closedAt && now - newest.closedAt.getTime() > REOPEN_MS;
	return newest && !isOver ? newest : null;
}

const chatTurn = (userId: string) => `chat:${userId}`;

export interface ChatSender {
	name: string | null;
	owner: TicketOwner;
	userId: string;
}

export interface ChatThread {
	messages: StoredTicketMessage[];
	ticket: StoredTicket;
}

export async function readChat(
	db: Db,
	owner: TicketOwner,
	now: number
): Promise<ChatThread | null> {
	const ticket = await currentChat(db, owner, now);
	return ticket && { messages: await readMessages(db, ticket._id), ticket };
}

/** Sends one message, opening the chat when there is none to go on with, and
 * lets the guide answer it when no person was asked for. */
export async function sendChatMessage(
	db: Db,
	sender: ChatSender,
	message: { id: string; person?: boolean; text: string },
	now: number
): Promise<ChatThread | null> {
	const { name, owner, userId } = sender;
	// One send at a time, so two quick first messages open one chat.
	await inTurn(chatTurn(userId), async () => {
		const chat = await currentChat(db, owner, now);
		const { id, text } = message;
		const stored =
			chat && (await storePlayerMessage(db, chat, text, [], now, id));
		const ticket =
			chat ??
			(await storeTicket(
				db,
				{
					category: SUPPORT_CHAT_CATEGORY,
					messageId: id,
					reporterName: name,
					source: "site",
					steamId: owner.steamId,
					text,
					userId,
				},
				[],
				now
			));
		// Staff have not had this chat yet.
		const isFirst = chat === null || Boolean(chat.assistant);
		let isForStaff = true;
		if (!message.person && isFirst) {
			const reply = guideReply(text);
			await addGuideReply(db, ticket, reply, id, now);
			isForStaff = !reply.stays;
		}
		if (isForStaff && stored?.isNew !== false) {
			await tellStaff(db, ticket, isFirst ? "new" : "message", now);
		}
	});
	return await readChat(db, owner, now);
}

/** Leaves the chat to staff. Asked again, or with no chat, nothing changes. */
export async function askForPerson(
	db: Db,
	{ owner, userId }: ChatSender,
	now: number
): Promise<ChatThread | null> {
	await inTurn(chatTurn(userId), async () => {
		const chat = await currentChat(db, owner, now);
		if (chat?.assistant) {
			await handOverToStaff(db, chat, now);
			await tellStaff(db, chat, "new", now);
		}
	});
	return await readChat(db, owner, now);
}
