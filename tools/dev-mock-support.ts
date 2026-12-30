// The support chat and a merc's own tickets in the mock API (see
// dev-mock-api.ts, game-data tickets.ts). EXAMPLE DATA ONLY, so the chat can
// be previewed without the database or a staff member to answer.
//
//   GET  /api/renown/support/chat            the example chat
//   POST /api/renown/support/chat/messages   { id, text } goes on with it
//   GET  /api/renown/tickets                 the example merc's tickets
//   GET  /api/renown/tickets/:number         one of them
//   MOCK_CHAT=none                           no chat yet, as on a first visit

import {
	type PlayerTicket,
	SUPPORT_CHAT_CATEGORY,
	type SupportChatAnswer,
	TICKET_TEXT_MAX,
	type TicketMessage,
	type TicketThread,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";
import { DAY, HOUR, MINUTE } from "./dev-mock/time";

const CHAT = "/api/renown/support/chat";
const TICKETS = "/api/renown/tickets";
const TICKET = /^\/api\/renown\/tickets\/\d+$/;

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

function message(
	id: string,
	author: TicketMessage["author"],
	age: number,
	text: string
): TicketMessage {
	return {
		at: ago(age),
		author,
		files: [],
		id,
		name: author === "staff" ? "Example Staff" : null,
		text,
	};
}

function ticket(
	number: number,
	age: number,
	own: Partial<PlayerTicket>
): PlayerTicket {
	return {
		category: null,
		createdAt: ago(age),
		map: null,
		number,
		server: null,
		source: "site",
		status: "open",
		subject: "",
		updatedAt: ago(age),
		...own,
	};
}

const chatThread: TicketThread = {
	messages: [
		message(
			"example-chat-1",
			"player",
			22 * MINUTE,
			"Hi! I finished the mission but my tour did not go up."
		),
		message(
			"example-chat-2",
			"staff",
			9 * MINUTE,
			"Thanks for writing. I can see the run, and the tour is on its way to your badge. It shows after your next match."
		),
		message(
			"example-chat-3",
			"player",
			4 * MINUTE,
			"It is there now, thank you!"
		),
	],
	ticket: ticket(204, 22 * MINUTE, {
		category: SUPPORT_CHAT_CATEGORY,
		subject: "Chat with support",
		updatedAt: ago(4 * MINUTE),
	}),
};

const reportThread: TicketThread = {
	messages: [
		message(
			"example-ticket-1",
			"player",
			6 * DAY,
			"The upgrade station did not open for me in wave 3."
		),
		message(
			"example-ticket-2",
			"staff",
			6 * DAY - 3 * HOUR,
			"This is fixed. Thank you for the report."
		),
	],
	ticket: ticket(187, 6 * DAY, {
		category: "bug",
		map: "mvm_decoy",
		source: "game",
		status: "closed",
		subject: "The upgrade station did not open",
		updatedAt: ago(6 * DAY - 3 * HOUR),
	}),
};

let chat: TicketThread | null =
	process.env.MOCK_CHAT === "none" ? null : chatThread;

const chatAnswer = (): MockAnswer =>
	ok({ chat, notifies: true } satisfies SupportChatAnswer);

async function send(request: Request): Promise<MockAnswer> {
	const { id, text } = await readJsonBody(request);
	if (
		typeof id !== "string" ||
		typeof text !== "string" ||
		!text.trim() ||
		text.length > TICKET_TEXT_MAX
	) {
		return refuse("Invalid message", 400);
	}
	const before = chat ?? { ...chatThread, messages: [] };
	if (!before.messages.some((sent) => sent.id === id)) {
		chat = {
			messages: [...before.messages, message(id, "player", 0, text.trim())],
			ticket: { ...before.ticket, status: "open", updatedAt: ago(0) },
		};
	}
	return chatAnswer();
}

export function handleMockSupport(
	request: Request,
	signedIn: boolean
): MockAnswer | Promise<MockAnswer> | null {
	const { pathname } = new URL(request.url);
	const isTicket = pathname === TICKETS || TICKET.test(pathname);
	const isChat = pathname === CHAT || pathname === `${CHAT}/messages`;
	if (!(isTicket || isChat)) {
		return null;
	}
	if (!signedIn) {
		return refuse("Sign in first", 401);
	}
	const threads = chat ? [chat, reportThread] : [reportThread];
	switch (`${request.method} ${pathname}`) {
		case `GET ${CHAT}`:
			return chatAnswer();
		case `POST ${CHAT}/messages`:
			return send(request);
		case `GET ${TICKETS}`:
			return ok({ tickets: threads.map((thread) => thread.ticket) });
		default: {
			const number = Number(pathname.split("/").at(-1));
			const thread = threads.find((entry) => entry.ticket.number === number);
			return thread && request.method === "GET"
				? ok(thread)
				: refuse("There is no such ticket", 404);
		}
	}
}
