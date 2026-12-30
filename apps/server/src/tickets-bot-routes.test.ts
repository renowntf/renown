import { afterAll, beforeEach, describe, expect, test } from "bun:test";

import type { Db } from "mongodb";

import {
	database,
	postJson,
	request,
	setSession,
	testEnv,
	useRenownRoutes,
} from "./renown-routes-harness";

// The bots' side of support tickets: the Steam bot opens tickets and reads
// a player's with the bot service token, both bots pull staff answers from
// the outbox, and Discord's /report opens tickets in process
// (discord/report-port.ts). Example data only.

useRenownRoutes();

const { clearBotLimiters } = await import("./routes/tickets-bot");
const { clearTicketLimiters } = await import("./routes/ticket-reader");
const { TICKETS, TICKET_MESSAGES, TICKET_DRAFTS } = await import(
	"./tickets/ticket-store"
);
const { TICKET_FILES } = await import("./tickets/ticket-files");
const { TICKET_OUTBOX } = await import("./tickets/ticket-outbox");
const { DISCORD_LINKS } = await import("./discord/link-store");
const { clearReportLimiter, reportPort } = await import(
	"./discord/report-port"
);

const TOKEN = "example-bot-api-token-0123456789abcdef";
const BOT = { authorization: `Bearer ${TOKEN}` };
const ADMIN = {
	user: { id: "bot-admin-1", name: "Example Staff", role: "admin" },
};
const MERC = { user: { id: "bot-merc-1", name: "Example Ada" } };
const STRANGER = { user: { id: "bot-merc-2", name: "Example Ben" } };
const PLAYER = "76561198000005001";
const OTHER = "76561198000005002";
const DISCORD_USER = "300000000000000001";
const PNG = new Uint8Array([
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3,
]);

function reset() {
	for (const name of [
		TICKETS,
		TICKET_MESSAGES,
		TICKET_FILES,
		TICKET_OUTBOX,
		TICKET_DRAFTS,
		DISCORD_LINKS,
		"account",
		"renown_ticket_counter",
		"renown_notifications",
		"renown_run_sessions",
		"renown_live_matches",
	]) {
		database.seed(name, []);
	}
}

async function json<T>(response: Response, status: number): Promise<T> {
	expect(response.status).toBe(status);
	return (await response.json()) as T;
}

const run = <A>(query: (db: Db) => Promise<A>) =>
	query(database as unknown as Db);

afterAll(() => {
	testEnv.RENOWN_BOT_API_TOKEN = undefined;
});

describe("Bot ticket routes", () => {
	beforeEach(() => {
		testEnv.RENOWN_BOT_API_TOKEN = TOKEN;
		clearBotLimiters();
		clearReportLimiter();
		reset();
		setSession(null);
	});

	test("answer 503 without the token, or with a wrong one", async () => {
		const ticket = { steamId: PLAYER, text: "Example report" };
		expect((await postJson("/api/renown/bot/tickets", ticket)).status).toBe(
			503
		);
		expect(
			(
				await postJson("/api/renown/bot/tickets", ticket, {
					authorization: "Bearer wrong",
				})
			).status
		).toBe(503);
		testEnv.RENOWN_BOT_API_TOKEN = undefined;
		expect(
			(await postJson("/api/renown/bot/tickets", ticket, BOT)).status
		).toBe(503);
		expect(database.documents(TICKETS)).toHaveLength(0);
	});

	test("the Steam bot opens a ticket filled from the player's last run", async () => {
		database.seed("renown_run_sessions", [
			{
				map: "mvm_decoy",
				serverId: "teufort-01",
				steamId: PLAYER,
				syncedAt: new Date(Date.now() - 60 * 60_000),
			},
		]);
		const opened = await json<{
			map: string;
			number: number;
			placeFrom: string;
			server: string;
			url: string;
		}>(
			await postJson(
				"/api/renown/bot/tickets",
				{ name: "Example Ada", steamId: PLAYER, text: "Robots stuck in spawn" },
				BOT
			),
			201
		);
		expect(opened).toEqual({
			map: "mvm_decoy",
			number: 1001,
			placeFrom: "session",
			server: "teufort-01",
			url: "http://localhost:3000/account/tickets/1001",
		});
		expect(database.documents(TICKETS)[0]).toMatchObject({
			reporterName: "Example Ada",
			source: "steam",
			steamId: PLAYER,
		});
		const list = await json<{ tickets: { number: number; status: string }[] }>(
			await request(`/api/renown/bot/tickets?steamId=${PLAYER}`, {
				headers: BOT,
			}),
			200
		);
		expect(list.tickets).toEqual([
			expect.objectContaining({ number: 1001, status: "open" }),
		]);
	});

	test("a report or reply sent again is the same ticket and message", async () => {
		const report = {
			id: "00000000-0000-4000-8000-000000000001",
			steamId: PLAYER,
			text: "Example report",
		};
		const open = async (body: object) =>
			(
				await json<{ number: number }>(
					await postJson("/api/renown/bot/tickets", body, BOT),
					201
				)
			).number;
		expect(await open(report)).toBe(1001);
		expect(await open(report)).toBe(1001);
		expect(database.documents(TICKETS)).toHaveLength(1);
		expect(database.documents(TICKET_MESSAGES)).toHaveLength(1);
		const reply = {
			id: "00000000-0000-4000-8000-000000000002",
			steamId: PLAYER,
			text: "More detail",
		};
		const answer = async () =>
			await postJson("/api/renown/bot/tickets/1001/messages", reply, BOT);
		expect((await answer()).status).toBe(201);
		expect((await answer()).status).toBe(201);
		expect(database.documents(TICKET_MESSAGES)).toHaveLength(2);
		// Another player's report never gets this ticket, whatever its id.
		expect(await open({ ...report, steamId: OTHER })).toBe(1002);
	});

	test("a reply from Steam goes only on the sender's own ticket", async () => {
		await postJson(
			"/api/renown/bot/tickets",
			{ steamId: PLAYER, text: "Example report" },
			BOT
		);
		const mine = await postJson(
			"/api/renown/bot/tickets/1001/messages",
			{ steamId: PLAYER, text: "More detail" },
			BOT
		);
		expect(mine.status).toBe(201);
		const theirs = await postJson(
			"/api/renown/bot/tickets/1001/messages",
			{ steamId: OTHER, text: "Not my ticket" },
			BOT
		);
		expect(theirs.status).toBe(404);
		expect(database.documents(TICKET_MESSAGES)).toHaveLength(2);
	});

	test("a staff answer to a Steam ticket waits in the outbox until the bot sends it", async () => {
		await postJson(
			"/api/renown/bot/tickets",
			{ steamId: PLAYER, text: "Example report" },
			BOT
		);
		setSession(ADMIN);
		await postJson("/api/renown/admin/tickets/1001/messages", {
			close: true,
			text: "Fixed, thanks.",
		});
		const pulled = await json<{
			notices: {
				id: string;
				link: string;
				text: string;
				ticket: number;
				to: string;
			}[];
		}>(
			await request("/api/renown/bot/outbox?for=steam", { headers: BOT }),
			200
		);
		expect(pulled.notices).toHaveLength(1);
		expect(pulled.notices[0]).toMatchObject({
			link: "http://localhost:3000/account/tickets/1001",
			ticket: 1001,
			to: PLAYER,
		});
		expect(pulled.notices[0]?.text).toContain("closed it");
		expect(pulled.notices[0]?.text).toContain("Fixed, thanks.");
		// Leased: a second pull does not send it twice.
		const again = await json<{ notices: unknown[] }>(
			await request("/api/renown/bot/outbox?for=steam", { headers: BOT }),
			200
		);
		expect(again.notices).toHaveLength(0);
		// Nothing for the Discord bot.
		const discord = await json<{ notices: unknown[] }>(
			await request("/api/renown/bot/outbox?for=discord", { headers: BOT }),
			200
		);
		expect(discord.notices).toHaveLength(0);
		const ack = await json<{ changed: number }>(
			await postJson(
				"/api/renown/bot/outbox/ack?for=steam",
				{ delivered: [pulled.notices[0]?.id], failed: [] },
				BOT
			),
			200
		);
		expect(ack.changed).toBe(1);
		expect(database.documents(TICKET_OUTBOX)[0]?.deliveredAt).toBeInstanceOf(
			Date
		);
		expect(
			(await request("/api/renown/bot/outbox?for=nope", { headers: BOT }))
				.status
		).toBe(400);
	});
});

describe("Discord /report port", () => {
	beforeEach(() => {
		clearReportLimiter();
		clearTicketLimiters();
		reset();
	});

	test("opens a ticket for the caller and keeps the files only for them", async () => {
		const files: Promise<number>[] = [];
		const port = reportPort(
			{
				fetchFile: (async () =>
					new Response(PNG, {
						headers: { "content-length": String(PNG.length) },
					})) as unknown as typeof fetch,
				now: Date.now,
				run,
			},
			(done) => files.push(done)
		);
		const shot = {
			contentType: "image/png",
			name: "shot.png",
			size: PNG.length,
			url: "https://cdn.discordapp.com/attachments/1/2/shot.png",
		};
		const key = await port.saveReportDraft(DISCORD_USER, [shot]);
		expect(await port.takeReportDraft("300000000000000009", key)).toBeNull();
		const kept = await port.takeReportDraft(DISCORD_USER, key);
		expect(kept).toEqual([shot]);
		expect(await port.takeReportDraft(DISCORD_USER, key)).toBeNull();

		const opened = await port.openTicket({
			discordUserId: DISCORD_USER,
			files: kept ?? [],
			map: null,
			reporterName: "example",
			server: "Example Server",
			steamId: PLAYER,
			text: "The tank went through the wall",
			when: null,
		});
		expect(opened).toEqual({
			map: null,
			number: 1001,
			ok: true,
			placeFrom: "reporter",
			server: "Example Server",
		});
		expect(await Promise.all(files)).toEqual([1]);
		const [first] = database.documents(TICKET_MESSAGES);
		expect(first?.files).toHaveLength(1);
		expect(database.documents(TICKETS)[0]).toMatchObject({
			discordUserId: DISCORD_USER,
			source: "discord",
		});
	});

	test("a staff answer to a Discord ticket waits for the presence to DM it", async () => {
		const port = reportPort({ now: Date.now, run });
		await port.openTicket({
			discordUserId: DISCORD_USER,
			files: [],
			map: null,
			reporterName: "example",
			server: null,
			steamId: null,
			text: "Example report",
			when: null,
		});
		testEnv.RENOWN_BOT_API_TOKEN = TOKEN;
		setSession(ADMIN);
		await postJson("/api/renown/admin/tickets/1001/messages", {
			text: "Looking into it.",
		});
		const pulled = await json<{ notices: { to: string }[] }>(
			await request("/api/renown/bot/outbox?for=discord", { headers: BOT }),
			200
		);
		expect(pulled.notices.map((notice) => notice.to)).toEqual([DISCORD_USER]);
	});

	test("a report from before the link is the merc's for as long as it stands", async () => {
		database.seed("account", [
			{ accountId: PLAYER, providerId: "steam", userId: MERC.user.id },
			{ accountId: OTHER, providerId: "steam", userId: STRANGER.user.id },
		]);
		await reportPort({ now: Date.now, run }).openTicket({
			discordUserId: DISCORD_USER,
			files: [],
			map: null,
			reporterName: "example",
			server: null,
			steamId: null,
			text: "Example report",
			when: null,
		});
		const fileId = "00000000-0000-4000-8000-000000000436";
		database.seed(TICKET_FILES, [
			{
				_id: fileId,
				data: PNG,
				name: "shot.png",
				ticket: 1001,
				type: "image/png",
			},
		]);
		const own = "/api/renown/tickets";
		const seesIt = async (): Promise<boolean> => {
			const list = await json<{ tickets: { number: number }[] }>(
				await request(own),
				200
			);
			const reads = [
				(await request(`${own}/1001`)).status,
				(await request(`${own}/1001/files/${fileId}`)).status,
				(await postJson(`${own}/1001/messages`, { text: "More" })).status,
			];
			const isThere = list.tickets.some((ticket) => ticket.number === 1001);
			expect(reads).toEqual(isThere ? [200, 200, 201] : [404, 404, 404]);
			return isThere;
		};
		setSession(MERC);
		expect(await seesIt()).toBe(false);

		database.seed(DISCORD_LINKS, [
			{ _id: DISCORD_USER, discordName: "example", steamId: PLAYER },
		]);
		expect(await seesIt()).toBe(true);
		setSession(STRANGER);
		expect(await seesIt()).toBe(false);
		setSession(ADMIN);
		await postJson("/api/renown/admin/tickets/1001/messages", {
			text: "Looking into it.",
		});
		expect(database.documents("renown_notifications")).toEqual([
			expect.objectContaining({
				link: "/account/tickets/1001",
				steamId: PLAYER,
			}),
		]);

		database.seed(DISCORD_LINKS, []);
		setSession(MERC);
		expect(await seesIt()).toBe(false);
	});

	test("files from anywhere but Discord's CDN are never fetched", async () => {
		let fetched = 0;
		const port = reportPort(
			{
				fetchFile: (async () => {
					fetched += 1;
					return new Response(PNG);
				}) as unknown as typeof fetch,
				now: Date.now,
				run,
			},
			() => undefined
		);
		await port.openTicket({
			discordUserId: DISCORD_USER,
			files: [
				{
					contentType: "image/png",
					name: "x.png",
					size: 10,
					url: "https://example.com/x.png",
				},
			],
			map: null,
			reporterName: "example",
			server: null,
			steamId: null,
			text: "Example report",
			when: null,
		});
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(fetched).toBe(0);
	});

	test("refuses a sixth report inside ten minutes", async () => {
		const port = reportPort({ now: Date.now, run });
		const input = {
			discordUserId: DISCORD_USER,
			files: [],
			map: null,
			reporterName: "example",
			server: null,
			steamId: null,
			text: "Example report",
			when: null,
		};
		for (let index = 0; index < 5; index++) {
			expect((await port.openTicket(input)).ok).toBe(true);
		}
		expect((await port.openTicket(input)).ok).toBe(false);
	});
});
