import { beforeEach, describe, expect, test } from "bun:test";

import {
	database,
	postJson,
	request,
	setSession,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";

// Support tickets (routes/tickets*.ts, tickets/*): the site's report form and
// the game's !report open them, the player reads and answers theirs on the
// account page, and staff answer and close them in the control room. Example
// data only: the accounts, ids and servers below are made up.

useRenownRoutes();

const { clearTraceLimiters } = await import("./routes/trace");
const { clearTicketLimiters } = await import("./routes/ticket-reader");
const { TICKETS, TICKET_MESSAGES } = await import("./tickets/ticket-store");
const { TICKET_FILES } = await import("./tickets/ticket-files");
const { TICKET_OUTBOX } = await import("./tickets/ticket-outbox");

const ADMIN = {
	user: { id: "ticket-admin-1", name: "Example Staff", role: "admin" },
};
const ADA = { user: { id: "ticket-ada-1", name: "Example Ada" } };
const BEN = { user: { id: "ticket-ben-1", name: "Example Ben" } };
const ADA_STEAM = "76561198000004001";
const OWN = { origin: "http://localhost:3000" };
const GAME = { authorization: `Bearer ${syncToken}` };
/** An id as the page makes one for what it sends. */
const sentId = (n: number) =>
	`00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PNG = new Uint8Array([
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82,
]);

function reset() {
	for (const name of [
		TICKETS,
		TICKET_MESSAGES,
		TICKET_FILES,
		TICKET_OUTBOX,
		"renown_ticket_counter",
		"renown_notifications",
		"renown_live_matches",
		"renown_run_sessions",
	]) {
		database.seed(name, []);
	}
	database.seed("account", [
		{ accountId: ADA_STEAM, providerId: "steam", userId: ADA.user.id },
	]);
}

function siteReport(report: Record<string, unknown>, files: Blob[] = []) {
	const form = new FormData();
	form.set("report", JSON.stringify(report));
	for (const [index, file] of files.entries()) {
		form.append("files", file, index ? `log${index}.txt` : "shot.png");
	}
	return request("/api/renown/reports", {
		body: form,
		headers: OWN,
		method: "POST",
	});
}

async function json<T>(response: Response, status: number): Promise<T> {
	expect(response.status).toBe(status);
	return (await response.json()) as T;
}

interface TicketAnswer {
	messages: {
		author: string;
		files: { url: string }[];
		name?: string;
		text: string;
	}[];
	ticket: Record<string, unknown>;
}

describe("Tickets", () => {
	beforeEach(() => {
		clearTraceLimiters();
		clearTicketLimiters();
		reset();
		setSession(null);
	});

	test("a site report opens a numbered ticket with its files", async () => {
		setSession(ADA);
		const answer = await json<{ reportId: string; ticket: number }>(
			await siteReport(
				{
					category: "match",
					map: "mvm_example",
					server: "Example Server",
					text: "The tank went through the wall on wave 3",
					when: "tonight",
				},
				[
					new Blob([PNG], { type: "image/png" }),
					new Blob(["L 12/14/2026 - Example log line"], { type: "text/plain" }),
				]
			),
			201
		);
		expect(answer.ticket).toBe(1001);
		const own = await json<TicketAnswer>(
			await request(`/api/renown/tickets/${answer.ticket}`),
			200
		);
		expect(own.ticket).toMatchObject({
			map: "mvm_example",
			placeFrom: "reporter",
			server: "Example Server",
			source: "site",
			status: "open",
			when: "tonight",
		});
		expect(own.messages[0]?.files).toHaveLength(2);
		const file = await request(own.messages[0]?.files[0]?.url ?? "");
		expect(file.status).toBe(200);
		expect(file.headers.get("content-type")).toBe("image/png");
		expect(file.headers.get("x-content-type-options")).toBe("nosniff");
		expect(new Uint8Array(await file.arrayBuffer())).toEqual(PNG);
		const log = await request(own.messages[0]?.files[1]?.url ?? "");
		expect(log.headers.get("content-disposition")).toStartWith("attachment");
		// The staff list links the report id for the trace search.
		setSession(ADMIN);
		const list = await json<{
			tickets: { reportId: string; userId: string }[];
		}>(await request("/api/renown/admin/tickets"), 200);
		expect(list.tickets[0]?.reportId).toBe(answer.reportId);
		expect(list.tickets[0]?.userId).toBe(ADA.user.id);
	});

	test("a JSON report still works, and a bad file is refused", async () => {
		setSession(ADA);
		const plain = await json<{ ticket: number }>(
			await postJson(
				"/api/renown/reports",
				{ category: "bug", text: "Button does nothing" },
				OWN
			),
			201
		);
		expect(plain.ticket).toBe(1001);
		const bad = await siteReport({ category: "bug", text: "See the file" }, [
			new Blob(["MZ\u0000\u0000binary"], { type: "application/octet-stream" }),
		]);
		expect(bad.status).toBe(400);
		expect(database.documents(TICKETS)).toHaveLength(1);
	});

	test("a report with no place gets the server and map of the player's last match", async () => {
		database.seed("renown_live_matches", [
			{
				_id: "teufort-01",
				label: "Example Teufort",
				map: "mvm_coaltown",
				steamIds: [ADA_STEAM],
				syncedAt: new Date(),
			},
		]);
		setSession(ADA);
		const { ticket } = await json<{ ticket: number }>(
			await postJson(
				"/api/renown/reports",
				{ category: "match", text: "Lag spikes every wave" },
				OWN
			),
			201
		);
		const own = await json<TicketAnswer>(
			await request(`/api/renown/tickets/${ticket}`),
			200
		);
		expect(own.ticket).toMatchObject({
			map: "mvm_coaltown",
			placeFrom: "live",
			server: "Example Teufort",
		});
	});

	test("the game's !report opens a ticket the player sees on their account", async () => {
		const report = await json<{ reportId: string; ticket: number }>(
			await postJson(
				"/api/renown/server-report",
				{
					map: "mvm_coaltown",
					matchId: "mvm_coaltown-1765700000",
					serverId: "teufort-01",
					steamId: ADA_STEAM,
					text: "no xp after wave 3",
				},
				GAME
			),
			201
		);
		setSession(ADA);
		const mine = await json<{ tickets: { number: number; source: string }[] }>(
			await request("/api/renown/tickets"),
			200
		);
		expect(mine.tickets).toEqual([
			expect.objectContaining({ number: report.ticket, source: "game" }),
		]);
	});

	test("another player sees nothing of a ticket, nor its files", async () => {
		setSession(ADA);
		const { ticket } = await json<{ ticket: number }>(
			await siteReport({ category: "bug", text: "Private report" }, [
				new Blob([PNG], { type: "image/png" }),
			]),
			201
		);
		const own = await json<TicketAnswer>(
			await request(`/api/renown/tickets/${ticket}`),
			200
		);
		const url = own.messages[0]?.files[0]?.url ?? "";
		setSession(BEN);
		expect((await request(`/api/renown/tickets/${ticket}`)).status).toBe(404);
		expect((await request(url)).status).toBe(404);
		expect(
			(
				await json<{ tickets: unknown[] }>(
					await request("/api/renown/tickets"),
					200
				)
			).tickets
		).toEqual([]);
		setSession(null);
		expect((await request(url)).status).toBe(401);
		setSession(ADMIN);
		expect((await request(url)).status).toBe(200);
	});

	test("staff answer: the player sees it, gets a notice, and can answer back", async () => {
		setSession(ADA);
		const { ticket } = await json<{ ticket: number }>(
			await postJson(
				"/api/renown/reports",
				{ category: "bug", text: "Locker will not open" },
				OWN
			),
			201
		);
		setSession(ADMIN);
		const answer = await json<{ message: { name: string }; status: string }>(
			await postJson(`/api/renown/admin/tickets/${ticket}/messages`, {
				text: "Fixed in today's update.",
			}),
			201
		);
		expect(answer).toMatchObject({
			message: { name: "Example Staff" },
			status: "answered",
		});
		const notices = database.documents("renown_notifications");
		expect(notices).toHaveLength(1);
		expect(notices[0]).toMatchObject({
			link: `/account/tickets/${ticket}`,
			steamId: ADA_STEAM,
		});
		// A site ticket: nothing for the bots to send.
		expect(database.documents(TICKET_OUTBOX)).toHaveLength(0);

		setSession(ADA);
		const own = await json<TicketAnswer>(
			await request(`/api/renown/tickets/${ticket}`),
			200
		);
		expect(own.ticket.status).toBe("answered");
		expect(own.messages.map((message) => message.author)).toEqual([
			"player",
			"staff",
		]);
		// Staff names stay with staff.
		expect(own.messages[1]?.name).toBeUndefined();
		const back = await postJson(`/api/renown/tickets/${ticket}/messages`, {
			text: "Still broken for me.",
		});
		expect(back.status).toBe(201);
		const after = await json<TicketAnswer>(
			await request(`/api/renown/tickets/${ticket}`),
			200
		);
		expect(after.ticket.status).toBe("open");
		expect(after.messages).toHaveLength(3);
	});

	test("staff list, filter, search and close", async () => {
		setSession(ADA);
		for (const text of ["First example report", "Second example report"]) {
			await postJson("/api/renown/reports", { category: "bug", text }, OWN);
		}
		setSession(ADMIN);
		const closed = await json<{ status: string }>(
			await postJson("/api/renown/admin/tickets/1001/status", {
				status: "closed",
			}),
			200
		);
		expect(closed.status).toBe("closed");
		const active = await json<{
			counts: Record<string, number>;
			tickets: { number: number }[];
		}>(await request("/api/renown/admin/tickets"), 200);
		expect(active.tickets.map((ticket) => ticket.number)).toEqual([1002]);
		expect(active.counts).toMatchObject({ closed: 1, open: 1 });
		const all = await json<{ tickets: unknown[] }>(
			await request("/api/renown/admin/tickets?status=all"),
			200
		);
		expect(all.tickets).toHaveLength(2);
		// A number finds its ticket, closed or not, whatever the filters say.
		const [first, ...others] = database.documents(TICKETS);
		database.seed(TICKETS, [{ ...first, reportId: "R-23456789" }, ...others]);
		for (const q of ["%231001", "1001&source=discord", "r-23456789"]) {
			const { tickets } = await json<{ tickets: { number: number }[] }>(
				await request(`/api/renown/admin/tickets?q=${q}`),
				200
			);
			expect(tickets.map((ticket) => ticket.number)).toEqual([1001]);
		}
		const bySteam = await json<{ tickets: unknown[] }>(
			await request(`/api/renown/admin/tickets?status=all&q=${ADA_STEAM}`),
			200
		);
		expect(bySteam.tickets).toHaveLength(2);
		// Words are no id: nothing, and not the whole list.
		const byWords = await json<{ tickets: unknown[] }>(
			await request("/api/renown/admin/tickets?status=all&q=coin"),
			200
		);
		expect(byWords.tickets).toEqual([]);
		const read = await json<TicketAnswer>(
			await request("/api/renown/admin/tickets/1002"),
			200
		);
		expect(read.ticket.steamId).toBe(ADA_STEAM);
	});

	test("a long list goes on where the page before ended", async () => {
		const at = Date.parse("2026-12-01T12:00:00.000Z");
		// Threes of the same moment, so pages also end between two of them.
		database.seed(
			TICKETS,
			Array.from({ length: 205 }, (_, index) => ({
				_id: 1001 + index,
				closedAt: null,
				createdAt: new Date(at),
				happenedAt: new Date(at),
				source: "site",
				status: "open",
				steamId: ADA_STEAM,
				subject: "Example report",
				updatedAt: new Date(at + Math.floor(index / 3) * 1000),
				userId: ADA.user.id,
			}))
		);
		const newestFirst = Array.from({ length: 205 }, (_, index) => 1205 - index);
		for (const [who, path] of [
			[ADA, "/api/renown/tickets"],
			[ADMIN, "/api/renown/admin/tickets"],
		] as const) {
			setSession(who);
			const pages: number[][] = [];
			let before: string | null = "";
			while (before !== null) {
				const answer: { next: string | null; tickets: { number: number }[] } =
					await json(await request(`${path}?before=${before}`), 200);
				pages.push(answer.tickets.map((ticket) => ticket.number));
				before = answer.next;
			}
			expect(pages.map((page) => page.length)).toEqual([100, 100, 5]);
			expect(pages.flat()).toEqual(newestFirst);
		}
	});

	test("the last button pressed decides, also for an answer sent again", async () => {
		setSession(ADA);
		await postJson(
			"/api/renown/reports",
			{ category: "bug", text: "Example report" },
			OWN
		);
		setSession(ADMIN);
		const answer = (close: boolean) =>
			postJson("/api/renown/admin/tickets/1001/messages", {
				close,
				id: sentId(1),
				text: "Fixed in today's update.",
			});
		expect(await json(await answer(false), 201)).toMatchObject({
			status: "answered",
		});
		expect(await json(await answer(true), 201)).toMatchObject({
			status: "closed",
		});
		expect(database.documents(TICKETS)[0]).toMatchObject({
			messageCount: 2,
			status: "closed",
		});
		expect(await json(await answer(false), 201)).toMatchObject({
			status: "answered",
		});
		expect(database.documents(TICKETS)[0]?.closedAt).toBeNull();
		expect(database.documents(TICKET_MESSAGES)).toHaveLength(2);
	});

	test("a message staff did not see keeps the ticket open when they close it", async () => {
		setSession(ADA);
		await postJson(
			"/api/renown/reports",
			{ category: "bug", text: "Example report" },
			OWN
		);
		const opened = database.documents(TICKET_MESSAGES)[0]?.at as Date;
		const later = new Date(opened.getTime() + 1);
		database.seed(TICKET_MESSAGES, [
			...database.documents(TICKET_MESSAGES),
			{
				_id: "1001-later",
				at: later,
				author: "player",
				authorName: null,
				files: [],
				text: "It is back again",
				ticket: 1001,
			},
		]);
		setSession(ADMIN);
		const close = (seen: Date) => ({ seen: seen.toISOString() });
		const byStatus = await postJson("/api/renown/admin/tickets/1001/status", {
			...close(opened),
			status: "closed",
		});
		expect(await json<{ status: string }>(byStatus, 200)).toEqual({
			status: "open",
		});
		const byAnswer = await postJson("/api/renown/admin/tickets/1001/messages", {
			...close(opened),
			close: true,
			text: "Fixed in today's update.",
		});
		expect(await json(byAnswer, 201)).toMatchObject({ status: "open" });
		expect(database.documents(TICKETS)[0]).toMatchObject({
			closedAt: null,
			status: "open",
		});
		// No notice says that it was closed.
		expect(
			database
				.documents("renown_notifications")
				.filter((notice) => String(notice.title).includes("closed"))
		).toHaveLength(0);
		const seen = await postJson("/api/renown/admin/tickets/1001/status", {
			...close(later),
			status: "closed",
		});
		expect(await json<{ status: string }>(seen, 200)).toEqual({
			status: "closed",
		});
	});

	test("staff read that a guest's report has no account behind it", async () => {
		for (const session of [null, ADA]) {
			setSession(session);
			const report = { category: "account", text: "I cannot sign in" };
			await postJson("/api/renown/reports", report, OWN);
		}
		setSession(ADMIN);
		const { tickets } = await json<{ tickets: { noAccount: boolean }[] }>(
			await request("/api/renown/admin/tickets"),
			200
		);
		expect(tickets.map((ticket) => ticket.noAccount)).toEqual([false, true]);
	});

	test("the control room's ticket routes are staff only", async () => {
		setSession(ADA);
		expect((await request("/api/renown/admin/tickets")).status).toBe(403);
		expect(
			(await postJson("/api/renown/admin/tickets/1001/messages", { text: "x" }))
				.status
		).toBe(403);
		setSession(null);
		expect((await request("/api/renown/tickets")).status).toBe(401);
	});
});
