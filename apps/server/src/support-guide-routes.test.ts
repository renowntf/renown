import { beforeEach, describe, expect, test } from "bun:test";
import {
	parseStaffTickets,
	parseSupportChat,
	type SupportChatAnswer,
} from "@renown/game-data";

import {
	ada,
	admin,
	advance,
	ben,
	database,
	eventBus,
	request,
	send,
	signIn,
	useChatRoutes,
} from "./chat-routes-harness";

// The guide in the support chat (guide/guide-answer.ts): it answers a new
// chat first, as itself, and is quiet as soon as a person is asked for or
// staff write. Example data only.

useChatRoutes();

const { clearTicketLimiters } = await import("./routes/ticket-reader");
const { TICKETS, TICKET_MESSAGES } = await import("./tickets/ticket-store");

const CHAT = "/api/renown/support/chat";
const QUESTION = "How do I link my Discord account?";
const id = (n: number) =>
	`00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Chat = NonNullable<SupportChatAnswer["chat"]>;

async function post(path: string, body: object): Promise<Chat | null> {
	const { data, response } = await send("POST", `${CHAT}${path}`, body);
	expect(data.error).toBeUndefined();
	expect(response.ok).toBe(true);
	return parseSupportChat(data)?.chat ?? null;
}

async function write(n: number, text: string, extra = {}): Promise<Chat> {
	advance(1000);
	const chat = await post("/messages", { id: id(n), text, ...extra });
	if (!chat) {
		throw new Error("The answer holds no chat");
	}
	return chat;
}

const authors = (chat: Chat | null) =>
	chat?.messages.map((message) => message.author);

describe("The guide in the support chat", () => {
	beforeEach(() => {
		clearTicketLimiters();
		signIn(ada);
	});

	test("it answers at once, as itself, with the page it is from", async () => {
		const chat = await write(1, QUESTION);
		expect(authors(chat)).toEqual(["player", "assistant"]);
		const answer = chat.messages[1];
		expect(answer?.guide).toEqual([
			{
				path: "/docs/discord-bot#link-your-discord-account",
				title: "Discord bot: Link your Discord account",
			},
		]);
		expect(answer?.name).toBeNull();
		expect(answer?.text.length).toBeGreaterThan(40);
		expect(chat.ticket).toMatchObject({ assistant: true, status: "open" });
		// Only staff's answers notify.
		expect(database.documents("renown_notifications")).toHaveLength(0);
		const next = await write(2, "What is the 2x bank?");
		expect(authors(next)).toEqual([
			"player",
			"assistant",
			"player",
			"assistant",
		]);
	});

	test("a question sent again is answered once", async () => {
		await write(1, QUESTION);
		const again = await write(1, QUESTION);
		expect(authors(again)).toEqual(["player", "assistant"]);
		expect(database.documents(TICKET_MESSAGES)).toHaveLength(2);
		expect(database.documents(TICKETS)[0]?.messageCount).toBe(2);
	});

	test("what it cannot answer goes to staff, and it is quiet then", async () => {
		const chat = await write(1, "My coin did not arrive");
		expect(authors(chat)).toEqual(["player", "assistant"]);
		expect(chat.messages[1]?.text).toContain("not a person");
		expect(chat.messages[1]?.guide).toEqual([]);
		expect(chat.ticket.assistant).toBe(false);
		const next = await write(2, QUESTION);
		expect(authors(next)).toEqual(["player", "assistant", "player"]);
	});

	test("a person before the first message: the guide says nothing", async () => {
		const chat = await write(1, QUESTION, { person: true });
		expect(authors(chat)).toEqual(["player"]);
		expect(chat.ticket.assistant).toBe(false);
	});

	test("a person asked for later, once and for all", async () => {
		expect(await post("/person", {})).toBeNull();
		await write(1, QUESTION);
		advance(1000);
		const { lastId } = eventBus();
		const asked = await post("/person", {});
		expect(authors(asked)).toEqual(["player", "assistant", "assistant"]);
		expect(asked?.ticket).toMatchObject({ assistant: false, status: "open" });
		expect(eventBus().lastId).toBeGreaterThan(lastId);
		advance(1000);
		expect((await post("/person", {}))?.messages).toHaveLength(3);
		expect(authors(await write(2, QUESTION))?.at(-1)).toBe("player");
	});

	test("after a staff answer the guide does not speak again", async () => {
		const { ticket } = await write(1, QUESTION);
		signIn(admin, "admin");
		advance(1000);
		await send("POST", `/api/renown/admin/tickets/${ticket.number}/messages`, {
			text: "Did that help?",
		});
		signIn(ada);
		const next = await write(2, "What is the 2x bank?");
		expect(authors(next)).toEqual(["player", "assistant", "staff", "player"]);
	});

	test("a chat it answered does not wait for staff, and has its own number", async () => {
		const guided = await write(1, QUESTION);
		signIn(ben);
		const waiting = await write(2, QUESTION, { person: true });
		signIn(admin, "admin");
		const list = async (status: string) => {
			const response = await request(
				`/api/renown/admin/tickets?status=${status}`
			);
			const answer = parseStaffTickets(await response.json());
			expect(answer?.counts).toMatchObject({ guided: 1, open: 1 });
			return answer?.tickets.map((ticket) => ticket.number);
		};
		expect(await list("open")).toEqual([waiting.ticket.number]);
		expect(await list("guided")).toEqual([guided.ticket.number]);
		expect(await list("active")).toHaveLength(2);
	});

	test("a visitor asks for nobody", async () => {
		await write(1, QUESTION);
		signIn(null);
		const { response } = await send("POST", `${CHAT}/person`, {});
		expect(response.status).toBe(401);
		expect((await request(CHAT)).status).toBe(401);
	});
});
