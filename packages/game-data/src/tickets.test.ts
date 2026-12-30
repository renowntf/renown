import { describe, expect, test } from "bun:test";

import { areasOf } from "./admin-access";
import { eventTopicAccess, parseTicketEvent } from "./events";
import {
	parseOwnTickets,
	parseStaffThread,
	parseStaffTickets,
	parseSupportChat,
	parseTicketMessage,
} from "./tickets";

// The support tickets as the API answers them, read strictly, and who may
// hear of them. Example data only.

const ticket = {
	category: "chat",
	createdAt: "2026-12-01T12:00:00.000Z",
	map: null,
	number: 1042,
	server: null,
	source: "site",
	status: "open",
	subject: "My coin did not arrive",
	updatedAt: "2026-12-01T12:00:00.000Z",
};
const message = {
	at: "2026-12-01T12:00:00.000Z",
	author: "player",
	files: [],
	id: "1042-a",
	text: "My coin did not arrive",
};

describe("Support tickets", () => {
	test("a chat, and an account with none yet", () => {
		const chat = { messages: [message], ticket };
		const answer = parseSupportChat({ chat, notifies: true });
		expect(answer?.chat?.ticket.number).toBe(1042);
		expect(answer?.chat?.messages[0]?.text).toBe("My coin did not arrive");
		expect(parseSupportChat({ chat: null, notifies: false })).toEqual({
			chat: null,
			notifies: false,
		});
		// A broken chat is no answer, not "no chat yet".
		expect(
			parseSupportChat({ chat: { messages: [message] }, notifies: true })
		).toBeNull();
		expect(parseSupportChat(null)).toBeNull();
	});

	test("a message needs a known author", () => {
		expect(parseTicketMessage(message)?.name).toBeNull();
		expect(parseTicketMessage({ ...message, author: "bot" })).toBeNull();
		expect(parseTicketMessage({ ...message, text: 5 })).toBeNull();
	});

	test("the guide's answer leads to a page of the guide and nowhere else", () => {
		const read = (path: string, author = "assistant") =>
			parseTicketMessage({
				...message,
				author,
				guide: [{ path, title: "Contracts: Rerolls" }],
			})?.guide ?? [];
		expect(read("/docs/contracts#rerolls")).toEqual([
			{ path: "/docs/contracts#rerolls", title: "Contracts: Rerolls" },
		]);
		expect(read("/docs")).toHaveLength(1);
		for (const path of [
			"javascript:alert(1)",
			"https://example.com/docs",
			"//example.com/docs",
			"/docs/../admin",
			"/docs/contracts?next=https://example.com",
		]) {
			expect(read(path)).toHaveLength(0);
		}
		// A message of anybody else has no such link.
		expect(read("/docs/contracts", "staff")).toHaveLength(0);
		expect(parseTicketMessage(message)?.guide).toEqual([]);
	});

	test("the guide has the last word only when the API says so", () => {
		const open = parseOwnTickets({ tickets: [ticket] })?.tickets[0];
		expect(open?.assistant).toBe(false);
		const own = { ...ticket, assistant: true };
		expect(parseOwnTickets({ tickets: [own] })?.tickets[0]?.assistant).toBe(
			true
		);
	});

	test("a file only ever leads to the ticket's own route", () => {
		const file = { id: "a1", name: "shot.png", type: "image/png" };
		const read = (url: string) =>
			parseTicketMessage({ ...message, files: [{ ...file, url }] })?.files ??
			[];
		expect(read("/api/renown/tickets/1042/files/a1")).toHaveLength(1);
		for (const url of [
			"javascript:alert(1)",
			"https://example.com/a1",
			"//example.com/api/renown/tickets/1042/files/a1",
			"/api/renown/tickets/1042/files/../../../auth",
		]) {
			expect(read(url)).toHaveLength(0);
		}
	});

	test("a list, and a thread as staff read it", () => {
		expect(parseOwnTickets({ tickets: [ticket] })?.tickets).toHaveLength(1);
		expect(parseOwnTickets({})).toBeNull();
		const thread = parseStaffThread({
			messages: [{ ...message, author: "staff", name: "Example Admin" }],
			ticket: {
				...ticket,
				errorId: null,
				matchId: null,
				messageCount: 2,
				reporterName: "Example Ada",
				reportId: null,
				steamId: "76561198000009001",
			},
		});
		expect(thread?.ticket.reporterName).toBe("Example Ada");
		expect(thread?.messages[0]?.name).toBe("Example Admin");
	});

	test("a page of a list says where the next one starts", () => {
		const next = "1796126400000-1042";
		expect(parseOwnTickets({ next, tickets: [ticket] })?.next).toBe(next);
		expect(parseOwnTickets({ next: null, tickets: [] })?.next).toBeNull();
		expect(parseOwnTickets({ tickets: [] })?.next).toBeNull();
		const counts = { answered: 1, closed: 2, guided: 3, open: 4 };
		const staff = parseStaffTickets({ counts, next, tickets: [ticket] });
		expect(staff).toMatchObject({ counts, next });
		// An API from before the guide's own number.
		const { guided: _, ...older } = counts;
		expect(
			parseStaffTickets({ counts: older, tickets: [] })?.counts.guided
		).toBe(0);
	});

	test("staff read whether a ticket has an account", () => {
		const read = (noAccount?: unknown) =>
			parseStaffThread({ messages: [], ticket: { ...ticket, noAccount } })
				?.ticket.noAccount;
		expect(read(true)).toBe(true);
		expect(read(false)).toBe(false);
		expect(read()).toBe(false);
	});

	test("a player follows their own topic, only admins the one of all", () => {
		expect(eventTopicAccess("support:me")).toBe("self");
		expect(eventTopicAccess("tickets")).toBe("staff");
		expect(eventTopicAccess("support:76561198000009001")).toBeNull();
		expect(areasOf("admin")).toContain("support");
		expect(areasOf("mod")).not.toContain("support");
	});

	test("an event carries a ticket's number and nothing else", () => {
		expect(parseTicketEvent({ number: 1042, text: "no" })).toEqual({
			number: 1042,
		});
		expect(parseTicketEvent({ number: "1042" })).toBeNull();
		expect(parseTicketEvent(null)).toBeNull();
	});
});
