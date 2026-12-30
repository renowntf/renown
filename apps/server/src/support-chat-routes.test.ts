import { beforeEach, describe, expect, test } from "bun:test";
import {
	EVENT_READY,
	parseSupportChat,
	parseTicketThread,
	type SupportChatAnswer,
	TICKET_EVENT,
} from "@renown/game-data";

import {
	ada,
	admin,
	advance,
	ben,
	database,
	eventBus,
	mod,
	noSteam,
	openStream,
	request,
	send,
	signIn,
	useChatRoutes,
} from "./chat-routes-harness";
import { addRow, signInStaff } from "./test-helpers/staff-session";

// The support chat (routes/support-chat.ts): a ticket shown live. A player
// writes, staff answer, and both see it without asking again; nobody else
// reads a word of it. Every message here is for a person; what the guide
// answers is in support-guide-routes.test.ts. Example data only.

useChatRoutes();

const { clearTicketLimiters } = await import("./routes/ticket-reader");
const { TICKETS, TICKET_MESSAGES } = await import("./tickets/ticket-store");

const CHAT = "/api/renown/support/chat";
const DAY = 24 * 60 * 60_000;
const id = (n: number) =>
	`00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function write(
	n: number,
	text: string
): Promise<NonNullable<SupportChatAnswer["chat"]>> {
	const { data, response } = await send("POST", `${CHAT}/messages`, {
		id: id(n),
		person: true,
		text,
	});
	expect(data.error).toBeUndefined();
	expect(response.status).toBe(201);
	const chat = parseSupportChat(data)?.chat;
	if (!chat) {
		throw new Error("The answer holds no chat");
	}
	return chat;
}

async function readChat(): Promise<SupportChatAnswer> {
	const response = await request(CHAT);
	expect(response.status).toBe(200);
	const answer = parseSupportChat(await response.json());
	if (!answer) {
		throw new Error("Not a support chat answer");
	}
	return answer;
}

/** A staff answer from the control room. */
function answer(number: number, text: string, extra: object = {}) {
	signIn(admin, "admin");
	return send("POST", `/api/renown/admin/tickets/${number}/messages`, {
		text,
		...extra,
	});
}

const notifications = () => database.documents("renown_notifications");
/** What the bus carried after an event, whoever follows it. */
function publishedAfter(afterId: number) {
	const seen: { data: unknown; topic: string }[] = [];
	eventBus()
		.subscribe(
			["tickets", `support:${ada.steamId}`, `support:account-${ada.id}`],
			(event) => seen.push({ data: event.data, topic: event.topic }),
			{ afterId }
		)
		.unsubscribe();
	return seen;
}

describe("Support chat", () => {
	beforeEach(() => clearTicketLimiters());

	test("a signed-out visitor reads and writes nothing", async () => {
		expect((await request(CHAT)).status).toBe(401);
		const { response } = await send("POST", `${CHAT}/messages`, {
			id: id(1),
			text: "Hello",
		});
		expect(response.status).toBe(401);
		expect(database.documents(TICKETS)).toHaveLength(0);
	});

	test("the first message opens one ticket, the next ones go on in it", async () => {
		signIn(ada);
		expect(await readChat()).toEqual({ chat: null, notifies: true });
		const first = await write(1, "My coin did not arrive");
		expect(first.ticket).toMatchObject({
			category: "chat",
			source: "site",
			status: "open",
			subject: "My coin did not arrive",
		});
		advance(1000);
		const second = await write(2, "It was on Decoy");
		expect(second.ticket.number).toBe(first.ticket.number);
		expect(second.messages.map((message) => message.text)).toEqual([
			"My coin did not arrive",
			"It was on Decoy",
		]);
		expect(database.documents(TICKETS)).toHaveLength(1);
		// The same thread stands under the player's tickets.
		const own = await request(`/api/renown/tickets/${first.ticket.number}`);
		expect(parseTicketThread(await own.json())?.messages).toHaveLength(2);
	});

	test("a message sent again after a lost answer is stored once", async () => {
		signIn(ada);
		await write(1, "Hello");
		advance(1000);
		const again = await write(1, "Hello");
		expect(again.messages).toHaveLength(1);
		advance(1000);
		await write(2, "Still there?");
		advance(1000);
		await write(2, "Still there?");
		expect(database.documents(TICKET_MESSAGES)).toHaveLength(2);
		expect(database.documents(TICKETS)[0]?.messageCount).toBe(2);
	});

	test("two first messages at once open one chat", async () => {
		signIn(ada);
		await Promise.all([write(1, "One"), write(2, "Two")]);
		expect(database.documents(TICKETS)).toHaveLength(1);
		expect(database.documents(TICKET_MESSAGES)).toHaveLength(2);
	});

	test("a staff answer sent again tells the player once", async () => {
		signIn(ada);
		const { ticket } = await write(1, "Hello");
		advance(1000);
		await answer(ticket.number, "We are looking", { id: id(9) });
		advance(1000);
		await answer(ticket.number, "We are looking", { id: id(9) });
		expect(database.documents(TICKET_MESSAGES)).toHaveLength(2);
		expect(notifications()).toHaveLength(1);
		signIn(ada);
		const { chat } = await readChat();
		expect(chat?.ticket.status).toBe("answered");
		expect(chat?.messages.at(-1)).toMatchObject({
			author: "staff",
			name: null,
			text: "We are looking",
		});
		// The staff member's name never leaves for the player.
		const raw = await (await request(CHAT)).text();
		expect(raw).not.toContain(admin.name);
	});

	test("an account with no Steam chats too, and is told it gets no notification", async () => {
		signIn(noSteam);
		await write(1, "I cannot link Steam");
		const { chat, notifies } = await readChat();
		expect(chat?.messages).toHaveLength(1);
		expect(notifies).toBe(false);
	});

	test("Steam connected after the first message: the answer notifies", async () => {
		signIn(noSteam);
		const { ticket } = await write(1, "I cannot link Steam");
		await answer(ticket.number, "Try again now");
		expect(notifications()).toHaveLength(0);
		addRow("account", {
			_id: "example-account-4",
			accountId: "76561198000009004",
			providerId: "steam",
			userId: noSteam.id,
		});
		signIn(noSteam);
		expect((await readChat()).notifies).toBe(true);
		advance(1000);
		await answer(ticket.number, "Did it work?");
		expect(notifications()).toHaveLength(1);
	});

	test("a closed chat goes on for a week, then a message starts a new one", async () => {
		signIn(ada);
		const { ticket } = await write(1, "Hello");
		await answer(ticket.number, "Done", { close: true });
		advance(6 * DAY);
		signIn(ada);
		expect((await readChat()).chat?.ticket.status).toBe("closed");
		const reopened = await write(2, "It is back");
		expect(reopened.ticket).toMatchObject({
			number: ticket.number,
			status: "open",
		});
		await answer(ticket.number, "Done again", { close: true });
		advance(8 * DAY);
		signIn(ada);
		expect((await readChat()).chat).toBeNull();
		const next = await write(3, "Something else");
		expect(next.ticket.number).not.toBe(ticket.number);
		expect(next.messages).toHaveLength(1);
	});

	test("the size and the rate are a ticket's", async () => {
		signIn(ada);
		for (const body of [
			{ id: id(1), text: "   " },
			{ id: id(1), text: "a".repeat(2001) },
			{ id: "not-an-id", text: "Hello" },
			{ text: "Hello" },
		]) {
			const { response } = await send("POST", `${CHAT}/messages`, body);
			expect(response.status).toBe(400);
		}
		for (let n = 1; n <= 10; n += 1) {
			await write(n, `Line ${n}`);
		}
		const { data, response } = await send("POST", `${CHAT}/messages`, {
			id: id(11),
			text: "One too many",
		});
		expect(response.status).toBe(429);
		expect(data.error).toContain("several messages");
		// The limit is the player's own.
		signIn(ben);
		await write(12, "Hello");
	});
});

describe("Support chat: who may read it", () => {
	beforeEach(() => clearTicketLimiters());

	test("another player gets their own chat and never this one", async () => {
		signIn(ada);
		const { ticket } = await write(1, "Only for staff");
		signIn(ben);
		expect((await readChat()).chat).toBeNull();
		const path = `/api/renown/tickets/${ticket.number}`;
		expect((await request(path)).status).toBe(404);
		const { response } = await send("POST", `${path}/messages`, {
			id: id(1),
			text: "Let me in",
		});
		expect(response.status).toBe(404);
		const bens = await write(2, "Hello");
		expect(bens.ticket.number).not.toBe(ticket.number);
		expect(bens.messages.map((message) => message.text)).toEqual(["Hello"]);
	});

	test("a staff answer reaches the player's stream, and nobody else's", async () => {
		signIn(ada);
		const { ticket } = await write(1, "Hello");
		const adas = await openStream("support:me");
		expect((await adas.next()).type).toBe(EVENT_READY);
		signIn(ben);
		const bens = await openStream("support:me");
		expect((await bens.next()).type).toBe(EVENT_READY);

		await answer(ticket.number, "A secret answer");
		const pushed = await adas.nextOf(TICKET_EVENT);
		// The number and nothing else: no text, no name, no id of a player.
		expect(pushed.data).toEqual({ number: ticket.number });
		expect(pushed.topic).toBe("support:me");

		// Ben's next event is his own ticket, so Ada's never came to him.
		signIn(ben);
		const own = await write(2, "Hello from Ben");
		expect((await bens.nextOf(TICKET_EVENT)).data).toEqual({
			number: own.ticket.number,
		});
	});

	test("an account with no Steam follows its chat live", async () => {
		signIn(noSteam);
		const { ticket } = await write(1, "Hello");
		const stream = await openStream("support:me");
		expect(stream.response.status).toBe(200);
		expect((await stream.next()).type).toBe(EVENT_READY);
		await answer(ticket.number, "Hello back");
		expect((await stream.nextOf(TICKET_EVENT)).data).toEqual({
			number: ticket.number,
		});
	});

	test("a signed-out visitor follows no support topic", async () => {
		expect((await openStream("support:me")).response.status).toBe(401);
		expect((await openStream("tickets")).response.status).toBe(403);
		signIn(ada);
		// Someone else's topic is not a topic at all.
		const other = await openStream(`support:${ben.steamId}`);
		expect(other.response.status).toBe(400);
	});

	test("only an admin with a passed second step follows every ticket", async () => {
		signIn(ada);
		expect((await openStream("tickets")).response.status).toBe(403);
		signIn(mod, "mod");
		expect((await openStream("tickets")).response.status).toBe(403);
		signInStaff("admin");
		expect((await openStream("tickets")).response.status).toBe(403);

		signInStaff("admin", new Date());
		const staff = await openStream("tickets");
		expect(staff.response.status).toBe(200);
		expect((await staff.next()).type).toBe(EVENT_READY);
		signIn(ada);
		const { ticket } = await write(1, "Is anyone there?");
		const pushed = await staff.nextOf(TICKET_EVENT);
		expect(pushed.data).toEqual({ number: ticket.number });
	});

	test("every change of a ticket is published, a retry is not", async () => {
		signIn(ada);
		const { ticket } = await write(1, "Hello");
		const { lastId } = eventBus();
		advance(1000);
		await write(1, "Hello");
		expect(publishedAfter(lastId)).toEqual([]);
		signIn(admin, "admin");
		await send("POST", `/api/renown/admin/tickets/${ticket.number}/status`, {
			status: "closed",
		});
		const data = { number: ticket.number };
		expect(publishedAfter(lastId)).toEqual([
			{ data, topic: `support:${ada.steamId}` },
			{ data, topic: `support:account-${ada.id}` },
			{ data, topic: "tickets" },
		]);
	});
});
