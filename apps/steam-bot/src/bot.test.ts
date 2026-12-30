import { describe, expect, test } from "bun:test";

import { API_DOWN, NO_TICKET, TicketApi } from "./api";
import { SteamBot, type SteamClient } from "./bot";
import { ASK_PLACE, ASK_TEXT, KEPT, KEPT_MS } from "./parse";

// The Steam bot on a fake Renown API and a fake Steam client: the ticket
// calls it makes and what it says back. Example ids and tokens only.

const API = "http://server.example:3000";
const TOKEN = "example-bot-api-token";
const PLAYER = "76561198000007001";
const STRANGER = "76561198000007009";

interface Call {
	body: Record<string, unknown> | null;
	method: string;
	url: string;
}

/** `chat` is what the bot wrote to a player before, as Steam keeps it. */
function harness(
	answer: (call: Call) => Response,
	chat: { at: string; text: string }[] | "down" = []
) {
	const calls: Call[] = [];
	const sent: { steamId: string; text: string }[] = [];
	const friends = new Set([PLAYER]);
	const added: string[] = [];
	const logs: string[] = [];
	const steam = { down: false, known: true };
	const api = new TicketApi({
		apiToken: TOKEN,
		apiUrl: API,
		fetch: async (url, init) => {
			expect((init.headers as Record<string, string>).Authorization).toBe(
				`Bearer ${TOKEN}`
			);
			const call = {
				body: init.body ? JSON.parse(String(init.body)) : null,
				method: init.method ?? "GET",
				url,
			};
			calls.push(call);
			return answer(call);
		},
	});
	const client: SteamClient = {
		addFriend: (steamId) => added.push(steamId),
		friendsKnown: () => steam.known,
		isFriend: (steamId) => steam.known && friends.has(steamId),
		send: async (steamId, text) => {
			if (steam.down) {
				throw new Error("Example chat outage");
			}
			sent.push({ steamId, text });
		},
		sentSince: async (_steamId, since) => {
			if (chat === "down") {
				throw new Error("Example outage");
			}
			return chat
				.filter((line) => Date.parse(line.at) >= since.getTime())
				.map((line) => line.text);
		},
	};
	let now = 1_000_000;
	const bot = new SteamBot({
		api,
		client,
		log: (line) => logs.push(line),
		now: () => now,
	});
	return {
		added,
		advance: (ms: number) => {
			now += ms;
		},
		bot,
		calls,
		logs,
		sent,
		steam,
	};
}

const opened = () =>
	Response.json(
		{
			map: "mvm_decoy",
			number: 1042,
			placeFrom: "session",
			server: "Example Server",
			url: "https://renown.example/account/tickets/1042",
		},
		{ status: 201 }
	);

describe("SteamBot", () => {
	test("accepts friend requests", () => {
		const h = harness(opened);
		h.bot.onFriendRequest(STRANGER);
		expect(h.added).toEqual([STRANGER]);
	});

	test("report <text> opens a ticket for the sender and answers its number", async () => {
		const h = harness(opened);
		await h.bot.onMessage(PLAYER, "report The tank clipped through the wall", "Example Ada");
		expect(h.calls).toEqual([
			{
				body: {
					id: expect.any(String),
					name: "Example Ada",
					steamId: PLAYER,
					text: "The tank clipped through the wall",
				},
				method: "POST",
				url: `${API}/api/renown/bot/tickets`,
			},
		]);
		const [answer] = h.sent;
		expect(answer?.steamId).toBe(PLAYER);
		expect(answer?.text).toContain("Ticket #1042 is open");
		expect(answer?.text).toContain("Example Server on mvm_decoy (your last match)");
		expect(answer?.text).toContain("https://renown.example/account/tickets/1042");
	});

	test("the guided report sends the place the player named", async () => {
		const h = harness(opened);
		await h.bot.onMessage(PLAYER, "report");
		await h.bot.onMessage(PLAYER, "Wave 4 never started");
		await h.bot.onMessage(PLAYER, "Example Server, mvm_rottenburg");
		expect(h.sent.map((line) => line.text).slice(0, 2)).toEqual([ASK_TEXT, ASK_PLACE]);
		expect(h.calls[0]?.body).toEqual({
			id: expect.any(String),
			map: "mvm_rottenburg",
			server: "Example Server",
			steamId: PLAYER,
			text: "Wave 4 never started",
		});
		// The report is done: the next message is not part of it.
		await h.bot.onMessage(PLAYER, "thanks");
		expect(h.calls).toHaveLength(1);
	});

	test("an API that is down or busy gets a plain answer", async () => {
		const down = harness(() => new Response("", { status: 503 }));
		await down.bot.onMessage(PLAYER, "report The tank clipped");
		expect(down.sent[0]?.text).toBe(`${API_DOWN}\n${KEPT}`);
		const busy = harness(() => new Response("", { status: 429 }));
		await busy.bot.onMessage(PLAYER, "report The tank clipped");
		expect(busy.sent[0]?.text).toContain("a lot just now");
	});

	test("tickets lists the sender's tickets", async () => {
		const h = harness(() =>
			Response.json({
				tickets: [{ number: 1042, status: "answered", subject: "Tank clipped" }],
			})
		);
		await h.bot.onMessage(PLAYER, "tickets");
		expect(h.calls[0]?.url).toBe(`${API}/api/renown/bot/tickets?steamId=${PLAYER}`);
		expect(h.sent[0]?.text).toContain("#1042 answered: Tank clipped");
	});

	test("reply adds to a ticket, and says when it is not theirs", async () => {
		const h = harness((call) =>
			call.url.endsWith("/1042/messages")
				? Response.json({ number: 1042, status: "open" }, { status: 201 })
				: Response.json({ error: "No such ticket" }, { status: 404 })
		);
		await h.bot.onMessage(PLAYER, "reply 1042 It happened again");
		expect(h.calls[0]?.body).toEqual({
			id: expect.any(String),
			steamId: PLAYER,
			text: "It happened again",
		});
		expect(h.sent[0]?.text).toBe("Added to ticket #1042. Staff will see it.");
		await h.bot.onMessage(PLAYER, "reply 1043 Not mine");
		expect(h.sent[1]?.text).toBe(NO_TICKET);
	});

	test("sends staff answers to friends and acknowledges them", async () => {
		const h = harness((call) =>
			call.url.includes("/outbox/ack")
				? Response.json({ changed: 2 })
				: Response.json({
						notices: [
							{
								id: "n1",
								link: "https://renown.example/account/tickets/1042",
								text: "Renown staff answered ticket #1042:\n\nFixed.",
								ticket: 1042,
								to: PLAYER,
							},
							{ id: "n2", link: "", text: "Closed.", ticket: 1043, to: STRANGER },
							{ bad: true },
						],
					})
		);
		expect(await h.bot.deliverOutbox()).toBe(1);
		expect(h.calls[0]?.url).toBe(`${API}/api/renown/bot/outbox?for=steam`);
		expect(h.sent).toEqual([
			{
				steamId: PLAYER,
				text: "Renown staff answered ticket #1042:\n\nFixed.\n\nhttps://renown.example/account/tickets/1042",
			},
		]);
		expect(h.calls[1]).toEqual({
			body: { delivered: ["n1"], failed: ["n2"] },
			method: "POST",
			url: `${API}/api/renown/bot/outbox/ack?for=steam`,
		});
		expect(h.logs.join("\n")).not.toContain(TOKEN);
	});

	test("waits with staff answers until the friend list is here", async () => {
		const h = harness(() => Response.json({ notices: [] }));
		h.steam.known = false;
		expect(await h.bot.deliverOutbox()).toBe(0);
		expect(h.calls).toHaveLength(0);
	});

	test("a connection lost in a round leaves the rest for later", async () => {
		const notice = (id: string) => ({
			id,
			link: "",
			text: `Example answer ${id}`,
			ticket: 1042,
			to: PLAYER,
		});
		const h = harness((call) =>
			call.url.includes("/outbox/ack")
				? Response.json({ changed: 1 })
				: Response.json({ notices: [notice("n1"), notice("n2"), notice("n3")] })
		);
		const push = h.sent.push.bind(h.sent);
		h.sent.push = (...lines) => {
			h.steam.known = false;
			return push(...lines);
		};
		expect(await h.bot.deliverOutbox()).toBe(1);
		expect(h.sent.map((line) => line.text)).toEqual(["Example answer n1"]);
		expect(h.calls.at(-1)?.body).toEqual({ delivered: ["n1"], failed: [] });
	});

	describe("a report or reply sent again", () => {
		/** An API that stores the first try, but whose answer to it is lost. */
		function lossy() {
			let calls = 0;
			return harness(() => {
				calls += 1;
				if (calls === 1) {
					throw new Error("Example timeout");
				}
				return opened();
			});
		}
		const ids = (h: ReturnType<typeof harness>) =>
			h.calls.map((call) => call.body?.id);

		test("is the same report when the player writes it again", async () => {
			const h = lossy();
			await h.bot.onMessage(PLAYER, "report The tank clipped");
			await h.bot.onMessage(PLAYER, "report The tank clipped");
			expect(h.calls).toHaveLength(2);
			expect(new Set(ids(h)).size).toBe(1);
			expect(h.sent[1]?.text).toContain("Ticket #1042 is open");
			// It arrived: the same words later are a new report.
			await h.bot.onMessage(PLAYER, "report The tank clipped");
			expect(ids(h)[2]).not.toBe(ids(h)[1]);
		});

		test("keeps a guided report for the next try", async () => {
			const h = lossy();
			await h.bot.onMessage(PLAYER, "report");
			await h.bot.onMessage(PLAYER, "Wave 4 never started");
			await h.bot.onMessage(PLAYER, "Example Server, mvm_rottenburg");
			expect(h.sent.at(-1)?.text).toContain(KEPT);
			h.advance(KEPT_MS / 2);
			await h.bot.onMessage(PLAYER, "report");
			expect(h.calls).toHaveLength(2);
			expect(h.calls[1]?.body).toEqual(h.calls[0]?.body);
			expect(h.sent.at(-1)?.text).toContain("Ticket #1042 is open");
			await h.bot.onMessage(PLAYER, "report");
			expect(h.sent.at(-1)?.text).toBe(ASK_TEXT);
		});

		test("cancel drops the report that was kept", async () => {
			const h = lossy();
			await h.bot.onMessage(PLAYER, "report The tank clipped");
			await h.bot.onMessage(PLAYER, "cancel");
			await h.bot.onMessage(PLAYER, "report");
			expect(h.sent.at(-1)?.text).toBe(ASK_TEXT);
			expect(h.calls).toHaveLength(1);
		});

		test("is the same report when Steam lost the bot's answer", async () => {
			const h = harness(opened);
			h.steam.down = true;
			await expect(
				h.bot.onMessage(PLAYER, "report The tank clipped")
			).rejects.toThrow("Example chat outage");
			h.steam.down = false;
			await h.bot.onMessage(PLAYER, "report The tank clipped");
			expect(new Set(ids(h)).size).toBe(1);
		});

		test("a reply keeps its id too, and another reply has its own", async () => {
			const h = lossy();
			await h.bot.onMessage(PLAYER, "reply 1042 It happened again");
			await h.bot.onMessage(PLAYER, "reply 1042 It happened again");
			await h.bot.onMessage(PLAYER, "reply 1042 And once more");
			expect(ids(h)[1]).toBe(ids(h)[0]);
			expect(ids(h)[2]).not.toBe(ids(h)[0]);
		});
	});

	describe("an answer handed out again", () => {
		const again = {
			again: true,
			at: "2026-11-20T12:00:00.000Z",
			id: "n1",
			link: "",
			text: "Renown staff answered ticket #1042:\n\nFixed.",
			ticket: 1042,
			to: PLAYER,
		};
		const outbox = (call: Call) =>
			call.url.includes("/outbox/ack")
				? Response.json({ changed: 1 })
				: Response.json({ notices: [again] });

		test("is acknowledged, not sent, when the API missed the first word", async () => {
			let acks = 0;
			const h = harness((call) => {
				if (call.url.includes("/outbox/ack")) {
					acks += 1;
					return new Response("", { status: acks === 1 ? 503 : 200 });
				}
				return Response.json({ notices: [{ ...again, again: acks > 0 }] });
			});
			await expect(h.bot.deliverOutbox()).rejects.toThrow("503");
			await h.bot.deliverOutbox();
			expect(h.sent).toHaveLength(1);
			expect(h.calls.at(-1)?.body).toEqual({ delivered: ["n1"], failed: [] });
		});

		test("is found in the chat after a restart of the bot", async () => {
			const h = harness(outbox, [
				{ at: "2026-11-20T12:00:05.000Z", text: again.text },
			]);
			await h.bot.deliverOutbox();
			expect(h.sent).toHaveLength(0);
			expect(h.calls.at(-1)?.body).toEqual({ delivered: ["n1"], failed: [] });
		});

		test("is sent when the chat does not show it since staff wrote it", async () => {
			const h = harness(outbox, [
				{ at: "2026-11-19T12:00:00.000Z", text: again.text },
				{ at: "2026-11-20T12:00:05.000Z", text: "Another answer" },
			]);
			await h.bot.deliverOutbox();
			expect(h.sent.map((line) => line.text)).toEqual([again.text]);
		});

		test("waits when the chat cannot be read", async () => {
			const h = harness(outbox, "down");
			expect(await h.bot.deliverOutbox()).toBe(0);
			expect(h.sent).toHaveLength(0);
			expect(h.calls).toHaveLength(1);
		});
	});
});
