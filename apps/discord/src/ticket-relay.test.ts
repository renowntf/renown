import { describe, expect, test } from "bun:test";

import {
	noticeMessage,
	type RelayDeps,
	type RelayNotice,
	relayConfig,
	relayOnce,
} from "./ticket-relay";

// The presence service's ticket DMs on a fake API and a fake Discord.
// Example ids and tokens only.

const API = "https://api.renown.example";
const API_TOKEN = "example-bot-api-token-0123456789abcdef";
const BOT_TOKEN = "example-bot-token";

const notice = (over: Partial<RelayNotice> = {}): RelayNotice => ({
	id: "n1",
	link: "https://renown.example/account/tickets/1001",
	text: "Renown staff answered ticket #1001:\n\nFixed, thanks.",
	ticket: 1001,
	to: "300000000000000001",
	...over,
});

interface Call {
	body: unknown;
	headers: Record<string, string>;
	method: string;
	url: string;
}

function harness(
	notices: unknown[],
	discord: (url: string) => Response = (url) =>
		url.endsWith("/users/@me/channels")
			? Response.json({ id: "900" })
			: Response.json({ id: "m1" })
) {
	const calls: Call[] = [];
	const logs: string[] = [];
	const deps: RelayDeps = {
		apiToken: API_TOKEN,
		apiUrl: API,
		botToken: BOT_TOKEN,
		fetch: async (url, init) => {
			calls.push({
				body: init.body ? JSON.parse(String(init.body)) : null,
				headers: init.headers as Record<string, string>,
				method: init.method ?? "GET",
				url,
			});
			if (url.startsWith(`${API}/api/renown/bot/outbox?`)) {
				return Response.json({ notices });
			}
			if (url.startsWith(`${API}/api/renown/bot/outbox/ack?`)) {
				return Response.json({ changed: 1 });
			}
			return discord(url);
		},
		log: (line) => logs.push(line),
	};
	return { calls, deps, logs };
}

describe("relayConfig", () => {
	test("runs only with both the API address and the token", () => {
		expect(relayConfig({})).toBeNull();
		expect(relayConfig({ RENOWN_API_URL: API })).toBeNull();
		expect(relayConfig({ RENOWN_BOT_API_TOKEN: API_TOKEN })).toBeNull();
		expect(
			relayConfig({ RENOWN_API_URL: "renown", RENOWN_BOT_API_TOKEN: API_TOKEN })
		).toBeNull();
		expect(
			relayConfig({ RENOWN_API_URL: `${API}/`, RENOWN_BOT_API_TOKEN: API_TOKEN })
		).toEqual({ apiToken: API_TOKEN, apiUrl: API });
	});
});

describe("relayOnce", () => {
	test("DMs each answer and acknowledges it", async () => {
		const h = harness([notice()]);
		expect(await relayOnce(h.deps)).toBe(1);
		const [pull, open, send, ack] = h.calls;
		expect(pull?.url).toBe(`${API}/api/renown/bot/outbox?for=discord`);
		expect(pull?.headers.Authorization).toBe(`Bearer ${API_TOKEN}`);
		expect(open?.body).toEqual({ recipient_id: "300000000000000001" });
		expect(open?.headers.Authorization).toBe(`Bot ${BOT_TOKEN}`);
		expect(send?.url).toBe("https://discord.com/api/v10/channels/900/messages");
		expect(send?.body).toEqual(noticeMessage(notice()));
		expect(ack?.body).toEqual({ delivered: ["n1"], failed: [] });
		expect(h.logs.join("\n")).not.toContain(API_TOKEN);
		expect(h.logs.join("\n")).not.toContain(BOT_TOKEN);
	});

	test("a player with closed DMs is failed; a Discord outage is tried later", async () => {
		const closed = harness([notice()], (url) =>
			url.endsWith("/users/@me/channels")
				? Response.json({ id: "900" })
				: Response.json({ code: 50_007 }, { status: 403 })
		);
		expect(await relayOnce(closed.deps)).toBe(0);
		expect(closed.calls.at(-1)?.body).toEqual({ delivered: [], failed: ["n1"] });

		const down = harness([notice()], () => new Response("", { status: 502 }));
		expect(await relayOnce(down.deps)).toBe(0);
		// Nothing to acknowledge: the lease runs out and it comes back.
		expect(down.calls.some((call) => call.url.includes("/ack"))).toBe(false);
	});

	test("a notice sent again after a lost answer carries the same nonce", async () => {
		const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
		const lost = harness([notice({ id })], (url) => {
			if (url.endsWith("/users/@me/channels")) {
				return Response.json({ id: "900" });
			}
			throw new Error("timed out");
		});
		expect(await relayOnce(lost.deps)).toBe(0);
		const again = harness([notice({ id })]);
		expect(await relayOnce(again.deps)).toBe(1);

		const [first, second] = [lost, again].map(
			(h) =>
				h.calls.find((call) => call.url.endsWith("/messages"))?.body as {
					enforce_nonce: boolean;
					nonce: string;
				}
		);
		expect(first?.nonce).toBe(id.replaceAll("-", "").slice(0, 25));
		expect(second).toEqual(first);
		expect(second?.enforce_nonce).toBe(true);
	});

	describe("an answer handed out again", () => {
		const again = notice({ again: true, at: "2026-11-20T12:00:00.000Z" });
		const dm = noticeMessage(again);
		/** The DMs as Discord answers them: no nonce, and the text trimmed. */
		const shown = (timestamp: string, description = again.text) => ({
			embeds: [{ description: description.trim(), title: dm.embeds[0]?.title }],
			timestamp,
		});
		const relay = async (messages: () => Response) => {
			const h = harness([again], (url) => {
				if (url.endsWith("/users/@me/channels")) {
					return Response.json({ id: "900" });
				}
				return url.includes("/messages?limit=")
					? messages()
					: Response.json({ id: "m1" });
			});
			await relayOnce(h.deps);
			return {
				ack: h.calls.find((call) => call.url.includes("/ack"))?.body,
				posts: h.calls.filter((call) => call.url.endsWith("/messages")).length,
			};
		};

		test("is not sent when the DMs show it", async () => {
			const done = { ack: { delivered: ["n1"], failed: [] }, posts: 0 };
			expect(
				await relay(() => Response.json([shown("2026-11-20T12:00:05.000Z")]))
			).toEqual(done);
			expect(await relay(() => Response.json([{ nonce: dm.nonce }]))).toEqual(
				done
			);
		});

		test("is sent when they do not, also after an older one that reads the same", async () => {
			const sent = { ack: { delivered: ["n1"], failed: [] }, posts: 1 };
			expect(await relay(() => Response.json([]))).toEqual(sent);
			expect(
				await relay(() =>
					Response.json([
						shown("2026-11-19T12:00:00.000Z"),
						shown("2026-11-20T12:00:05.000Z", "Another answer"),
						{ content: "thanks!", embeds: [] },
					])
				)
			).toEqual(sent);
		});

		test("waits when the DMs cannot be read", async () => {
			expect(await relay(() => new Response("", { status: 502 }))).toEqual({
				ack: undefined,
				posts: 0,
			});
		});
	});

	test("every call has a time limit", async () => {
		const h = harness([notice()]);
		const signals: unknown[] = [];
		const { fetch } = h.deps;
		h.deps.fetch = (url, init) => {
			signals.push(init.signal);
			return fetch(url, init);
		};
		await relayOnce(h.deps);
		expect(signals).toHaveLength(4);
		expect(signals.every((signal) => signal instanceof AbortSignal)).toBe(true);
	});

	test("skips what is not a notice and fails an id that is not a Discord user", async () => {
		const h = harness([{ id: 3 }, notice({ id: "n2", to: "not-a-user" })]);
		await relayOnce(h.deps);
		expect(h.calls.filter((call) => call.url.startsWith("https://discord.com/"))).toHaveLength(0);
		expect(h.calls.at(-1)?.body).toEqual({ delivered: [], failed: ["n2"] });
	});

	test("an outbox that refuses is logged without the token", async () => {
		const h = harness([]);
		h.deps.fetch = async () => new Response("", { status: 503 });
		expect(await relayOnce(h.deps)).toBe(0);
		expect(h.logs).toEqual(["ticket relay: outbox answered 503"]);
	});

	test("the DM pings nobody and links the ticket", () => {
		const message = noticeMessage(notice({ text: "@everyone x".repeat(900) }));
		expect(message.allowed_mentions).toEqual({ parse: [] });
		expect(message.embeds[0]?.description.length).toBeLessThanOrEqual(4000);
		expect(message.embeds[0]?.url).toBe(
			"https://renown.example/account/tickets/1001"
		);
	});
});
