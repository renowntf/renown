import { beforeEach, describe, expect, test } from "bun:test";

import {
	ada,
	admin,
	advance,
	ben,
	database,
	mod,
	send,
	signIn,
	useChatRoutes,
} from "./chat-routes-harness";
import { addRow } from "./test-helpers/staff-session";

// Who hears that a player waits for staff, and when (tickets/ticket-staff.ts).
// Example data only.

useChatRoutes();

const { clearTicketLimiters } = await import("./routes/ticket-reader");

const CHAT = "/api/renown/support/chat";
const QUESTION = "How do I link my Discord account?";
const MINUTE = 60_000;
const id = (n: number) =>
	`00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function onStaff(merc: { name: string; steamId: string }, role: string): void {
	addRow("renown_staff_admins", {
		_id: merc.steamId,
		addedBy: { id: "example", name: "Example" },
		flags: "",
		immunity: 0,
		name: merc.name,
		role,
		servers: ["*"],
		steamId: merc.steamId,
		updatedAt: new Date(0),
	});
}

/** One line in the support chat, for a person unless `person` is false. */
async function write(n: number, text: string, person = true): Promise<void> {
	signIn(ada);
	const { response } = await send("POST", `${CHAT}/messages`, {
		id: id(n),
		person,
		text,
	});
	expect(response.status).toBe(201);
}

async function answer(extra: object = {}): Promise<void> {
	signIn(admin, "admin");
	const { response } = await send(
		"POST",
		"/api/renown/admin/tickets/1001/messages",
		{ text: "Looking into it.", ...extra }
	);
	expect(response.ok).toBe(true);
}

/** What staff got, as "title" per notification of one of them. */
const told = (steamId = admin.steamId) =>
	database
		.documents("renown_notifications")
		.filter((doc) => doc.steamId === steamId)
		.map((doc) => doc.title);

describe("staff hear of a waiting player", () => {
	beforeEach(() => {
		clearTicketLimiters();
		onStaff(admin, "owner");
		onStaff(ben, "admin");
		onStaff(mod, "moderator");
	});

	test("owners and admins of a new ticket, nobody else", async () => {
		await write(1, "My coin did not arrive");
		expect(told()).toEqual(["New ticket #1001"]);
		expect(told(ben.steamId)).toEqual(["New ticket #1001"]);
		expect(told(mod.steamId)).toEqual([]);
		expect(told(ada.steamId)).toEqual([]);
		expect(database.documents("renown_notifications")[0]).toMatchObject({
			body: "My coin did not arrive",
			link: "/admin/support/1001",
		});
	});

	test("not the staff member who wrote the ticket", async () => {
		onStaff(ada, "admin");
		await write(1, "My coin did not arrive");
		expect(told()).toHaveLength(1);
		expect(told(ada.steamId)).toEqual([]);
	});

	test("once an hour while nobody answers", async () => {
		await write(1, "My coin did not arrive");
		advance(MINUTE);
		await write(2, "It was the gold one");
		expect(told()).toHaveLength(1);
		advance(61 * MINUTE);
		await write(3, "Is anyone there?");
		expect(told()).toEqual(["New ticket #1001", "New message on ticket #1001"]);
	});

	test("at once of the player's word after a staff answer or a close", async () => {
		await write(1, "My coin did not arrive");
		advance(MINUTE);
		await answer();
		advance(MINUTE);
		await write(2, "Thank you, it is here");
		expect(told()).toHaveLength(2);
		advance(MINUTE);
		await answer({ close: true });
		advance(MINUTE);
		await write(3, "One more thing");
		expect(told()).toHaveLength(3);
	});

	test("a message sent again after a lost answer tells once", async () => {
		await write(1, "My coin did not arrive");
		advance(MINUTE);
		await answer();
		advance(MINUTE);
		await write(2, "Thank you");
		await write(2, "Thank you");
		expect(told()).toHaveLength(2);
	});

	test("not of a chat the guide answers, until a person is asked for", async () => {
		await write(1, QUESTION, false);
		expect(told()).toEqual([]);
		signIn(ada);
		await send("POST", `${CHAT}/person`, {});
		expect(told()).toEqual(["New ticket #1001"]);
	});

	test("of a chat the guide has no answer for", async () => {
		await write(1, "My coin did not arrive", false);
		expect(told()).toEqual(["New ticket #1001"]);
	});
});
