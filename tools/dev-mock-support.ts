// The support chat and a merc's own tickets in the mock API (see
// dev-mock-api.ts, game-data tickets.ts). EXAMPLE DATA ONLY, so the chat can
// be previewed without the database or a staff member to answer.
//
//   GET  /api/renown/support/chat            the example chat
//   POST /api/renown/support/chat/messages   { id, text } goes on with it
//   POST /api/renown/support/chat/person     leaves the chat to staff
//   GET  /api/renown/tickets                 the example merc's tickets
//   GET  /api/renown/tickets/:number         one of them
//   MOCK_CHAT=none                           no chat yet, as on a first visit
//   MOCK_CHAT=guide                          the guide answered the first question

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
	text: string,
	guide: TicketMessage["guide"] = []
): TicketMessage {
	return {
		at: ago(age),
		author,
		files: [],
		guide,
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
		assistant: false,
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

const GUIDE_ANSWER =
	"One free reroll a day, back at 00:00 UTC.\nEach Contract Reroll held gives one more.";

const guideMessage = (id: string, age: number) =>
	message(id, "assistant", age, GUIDE_ANSWER, [
		{
			path: "/docs/contracts-rotation#rerolls",
			title: "Daily orders and weekly operations: Rerolls",
		},
	]);

const guidedThread: TicketThread = {
	messages: [
		message(
			"example-chat-1",
			"player",
			2 * MINUTE,
			"How often can I reroll a daily order?"
		),
		guideMessage("example-chat-1-guide", 2 * MINUTE),
	],
	ticket: ticket(204, 2 * MINUTE, {
		assistant: true,
		category: SUPPORT_CHAT_CATEGORY,
		subject: "How often can I reroll a daily order?",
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

const OPENING: Record<string, TicketThread | null> = {
	guide: guidedThread,
	none: null,
};
const opening = OPENING[process.env.MOCK_CHAT ?? ""];
let chat: TicketThread | null = opening === undefined ? chatThread : opening;

const chatAnswer = (): MockAnswer =>
	ok({ chat, notifies: true } satisfies SupportChatAnswer);

async function send(request: Request): Promise<MockAnswer> {
	const { id, person, text } = await readJsonBody(request);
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
		// The guide answers a new chat, and goes on until a person is asked for.
		const assistant = !person && (chat === null || chat.ticket.assistant);
		chat = {
			messages: [
				...before.messages,
				message(id, "player", 0, text.trim()),
				...(assistant ? [guideMessage(`${id}-guide`, 0)] : []),
			],
			ticket: {
				...before.ticket,
				assistant,
				status: "open",
				updatedAt: ago(0),
			},
		};
	}
	return chatAnswer();
}

function askForPerson(): MockAnswer {
	if (chat?.ticket.assistant) {
		chat = {
			messages: [
				...chat.messages,
				message(
					"example-chat-person",
					"assistant",
					0,
					"You asked for a person. Staff have this chat now and answer when they are around."
				),
			],
			ticket: { ...chat.ticket, assistant: false, updatedAt: ago(0) },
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
	const isChat =
		pathname === CHAT ||
		pathname === `${CHAT}/messages` ||
		pathname === `${CHAT}/person`;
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
		case `POST ${CHAT}/person`:
			return askForPerson();
		case `GET ${TICKETS}`:
			return ok({
				next: null,
				tickets: threads.map((thread) => thread.ticket),
			});
		default: {
			const number = Number(pathname.split("/").at(-1));
			const thread = threads.find((entry) => entry.ticket.number === number);
			return thread && request.method === "GET"
				? ok(thread)
				: refuse("There is no such ticket", 404);
		}
	}
}
