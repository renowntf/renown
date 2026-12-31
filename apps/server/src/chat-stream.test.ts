import { describe, expect, test } from "bun:test";
import {
	CHAT_EVENTS,
	CHAT_STANDING_EVENT,
	EVENT_READY,
	EVENT_RESET,
} from "@renown/game-data";
import { z } from "zod";

import {
	ada,
	admin,
	advance,
	ben,
	cal,
	eventBus,
	openStream,
	openStreamCount,
	request,
	said,
	send,
	signIn,
	streamLimits,
	streamTuning,
	useChatRoutes,
} from "./chat-routes-harness";
import { CLIENT_IP_HEADER } from "./lib/client-ip";
import { signInStaff } from "./test-helpers/staff-session";

// The chat over the live event stream. Example data only.

useChatRoutes();

// Every field a pushed line may have, and nothing else: strict, so a private
// field (an address, a user id, an email) that leaks fails the test.
const pushedLineSchema = z
	.object({
		at: z.string(),
		author: z
			.object({
				avatar: z.string().nullable(),
				name: z.string(),
				steamId: z.string(),
			})
			.strict()
			.nullable(),
		badges: z
			.object({
				classId: z.string().nullable(),
				collectorLevel: z.number().nullable(),
				inGame: z
					.object({ label: z.string(), serverId: z.string() })
					.strict()
					.nullable(),
				level: z.number().nullable(),
				role: z.enum(["admin", "mod"]).nullable(),
				title: z.string().nullable(),
			})
			.strict()
			.nullable(),
		id: z.string(),
		kind: z.enum(["player", "system"]),
		mentions: z.array(z.string()),
		replyTo: z
			.object({ id: z.string(), name: z.string(), quote: z.string() })
			.strict()
			.nullable(),
		source: z.object({ kind: z.literal("web") }).strict(),
		system: z.null(),
		text: z.string(),
	})
	.strict();

const SSE_ID = /^id: ?(\d+)$/m;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("Chat stream: lines arrive without asking again", () => {
	test("a line posted by one merc reaches another merc's and a guest's stream", async () => {
		signIn(ben);
		const bens = await openStream("chat,live-counts");
		expect(bens.response.status).toBe(200);
		expect(bens.response.headers.get("content-type")).toContain(
			"text/event-stream"
		);
		expect((await bens.next()).type).toBe(EVENT_READY);
		signIn(null);
		const guests = await openStream("chat");
		expect((await guests.next()).type).toBe(EVENT_READY);

		signIn(ada);
		const line = await said('hello <b>all</b> <img src=x onerror="alert(1)">');
		for (const stream of [bens, guests]) {
			const event = await stream.nextOf(CHAT_EVENTS.line);
			expect(event.topic).toBe("chat");
			expect(event.data).toEqual(line);
			// Text only, as written: the page draws it as text.
			expect(pushedLineSchema.parse(event.data).text).toBe(
				'hello <b>all</b> <img src=x onerror="alert(1)">'
			);
		}
	});

	test("a deleted line is taken off every open chat", async () => {
		signIn(ben);
		const line = await said("a line to delete");
		signIn(null);
		const stream = await openStream("chat");
		signIn(admin, "admin");
		await send("DELETE", `/api/renown/chat/lines/${line.id}`, {});
		const event = await stream.nextOf(CHAT_EVENTS.removed);
		expect(event.data).toEqual({ id: line.id });
	});

	test("a reconnect gets the lines it missed, and a stale id is told to fetch again", async () => {
		signIn(null);
		const first = await openStream("chat");
		const ready = await first.next();
		const lastId = (ready.data as { lastId: string }).lastId;
		await first.close();
		signIn(ada);
		const missed = await said("while you were away");
		signIn(null);
		const again = await openStream("chat", { lastEventId: lastId });
		expect((await again.next()).type).toBe(EVENT_READY);
		expect((await again.nextOf(CHAT_EVENTS.line)).data).toEqual(missed);
		const stale = await openStream("chat", { lastEventId: "12" });
		expect((await stale.next()).type).toBe(EVENT_READY);
		expect((await stale.next()).type).toBe(EVENT_RESET);
	});

	test("a browser that loses the stream before the first event comes back to its place", async () => {
		signIn(null);
		/** The first message as the browser reads it, with its own id line. */
		const firstMessage = async (query = "") => {
			const response = await request(`/api/renown/events?topics=chat${query}`);
			const reader = response.body?.getReader();
			const chunk = await reader?.read();
			await reader?.cancel();
			return new TextDecoder().decode(chunk?.value);
		};
		const id = SSE_ID.exec(await firstMessage())?.[1];
		if (!id) {
			throw new Error("the stream's first message has no id");
		}
		signIn(ada);
		const missed = await said("in the gap");
		signIn(null);
		// A stream that goes on from an id keeps it until it gets what it missed.
		expect(await firstMessage(`&lastEventId=${id}`)).not.toMatch(SSE_ID);
		const again = await openStream("chat", { lastEventId: id });
		expect((await again.nextOf(CHAT_EVENTS.line)).data).toEqual(missed);
	});
});

describe("Chat stream: nothing private", () => {
	test("reports, mutes and the admin log are never pushed on the public topic", async () => {
		signIn(ben);
		const line = await said("report me");
		signIn(null);
		const guests = await openStream("chat,live-counts");
		await guests.next();
		signIn(ada);
		await send("POST", "/api/renown/chat/report", {
			lineId: line.id,
			note: "a private note",
			reason: "abuse",
		});
		signIn(admin, "admin");
		await send("POST", "/api/renown/chat/mod/mutes", {
			minutes: 10,
			reason: "a private reason",
			steamId: ben.steamId,
		});
		await send("POST", `/api/renown/chat/mod/reports/${line.id}/close`);
		advance(3000);
		signIn(cal);
		const marker = await said("marker");
		// The next chat event the guest gets is the marker: nothing came between.
		const seen: string[] = [];
		for (;;) {
			const event = await guests.next();
			seen.push(JSON.stringify(event));
			if (event.type === CHAT_EVENTS.line) {
				expect(event.data).toEqual(marker);
				break;
			}
		}
		const all = seen.join("\n");
		for (const secret of [
			"a private note",
			"a private reason",
			ada.steamId,
			admin.name,
			admin.id,
			CHAT_STANDING_EVENT,
		]) {
			expect(all).not.toContain(secret);
		}
	});

	test("a merc's own topic tells only that merc about their mute", async () => {
		signIn(ben);
		const bens = await openStream("chat,chat:me");
		expect(bens.response.status).toBe(200);
		signIn(cal);
		const cals = await openStream("chat,chat:me");
		signIn(admin, "admin");
		await send("POST", "/api/renown/chat/mod/mutes", {
			minutes: 10,
			reason: "Spam",
			steamId: ben.steamId,
		});
		const standing = await bens.nextOf(CHAT_STANDING_EVENT);
		// The topic is named as it was asked for, and the admin is not named.
		expect(standing.topic).toBe("chat:me");
		expect(JSON.stringify(standing)).not.toContain(admin.name);
		expect(standing.data).toMatchObject({
			mute: { by: "Admin", reason: "Spam" },
		});
		advance(3000);
		signIn(ada);
		const marker = await said("marker");
		for (;;) {
			const event = await cals.next();
			expect(event.type).not.toBe(CHAT_STANDING_EVENT);
			if (event.type === CHAT_EVENTS.line) {
				expect(event.data).toEqual(marker);
				break;
			}
		}
	});

	test("a guest cannot follow a merc's own topic, and nobody can name another merc's", async () => {
		signIn(null);
		expect((await request("/api/renown/events?topics=chat:me")).status).toBe(
			401
		);
		signIn(ada);
		for (const topics of [
			`chat:${ben.steamId}`,
			`chat,chat:${ben.steamId}`,
			"chat:*",
			"chat:",
			"nonsense",
			"",
		]) {
			const response = await request(`/api/renown/events?topics=${topics}`);
			expect(`${topics} ${response.status}`).toBe(`${topics} 400`);
		}
		expect(openStreamCount()).toBe(0);
	});
});

describe("Chat stream: limits and clean-up", () => {
	test("one account has a limit of open streams, whatever address it comes from", async () => {
		signIn(ada);
		for (let index = 0; index < streamLimits.perUser; index += 1) {
			const stream = await openStream("chat", {
				address: `203.0.113.${index + 1}`,
			});
			expect(stream.response.status).toBe(200);
		}
		const over = await request("/api/renown/events?topics=chat", {
			headers: { [CLIENT_IP_HEADER]: "203.0.113.99" },
		});
		expect(over.status).toBe(429);
		expect(over.headers.get("retry-after")).toBe("30");
		// Another merc is not held back by it.
		signIn(ben);
		expect((await openStream("chat")).response.status).toBe(200);
	});

	test("guests of one address share a limit", async () => {
		signIn(null);
		const from = { address: "203.0.113.50" };
		for (let index = 0; index < streamLimits.perUser; index += 1) {
			expect((await openStream("chat", from)).response.status).toBe(200);
		}
		const over = await request("/api/renown/events?topics=chat", {
			headers: { [CLIENT_IP_HEADER]: from.address },
		});
		expect(over.status).toBe(429);
		expect(
			(await openStream("chat", { address: "203.0.113.51" })).response.status
		).toBe(200);
	});

	test("one address has a limit across accounts", async () => {
		streamLimits.perAddress = 3;
		const from = { address: "203.0.113.60" };
		for (const merc of [ada, ben, cal]) {
			signIn(merc);
			expect((await openStream("chat", from)).response.status).toBe(200);
		}
		signIn(admin, "admin");
		const over = await request("/api/renown/events?topics=chat", {
			headers: { [CLIENT_IP_HEADER]: from.address },
		});
		expect(over.status).toBe(429);
		expect(
			(await openStream("chat", { address: "203.0.113.61" })).response.status
		).toBe(200);
	});

	test("a new stream of the same tab replaces the old one", async () => {
		signIn(ada);
		const first = await openStream("live-counts", { tab: "tab-1" });
		await first.next();
		const second = await openStream("chat,live-counts", { tab: "tab-1" });
		expect(second.response.status).toBe(200);
		expect(openStreamCount(ada.id)).toBe(1);
		// The old one ends: its reader sees the close.
		await expect(
			(async () => {
				for (;;) {
					await first.next();
				}
			})()
		).rejects.toThrow("The stream closed");
		await wait(20);
		expect(eventBus().listeners("live-counts")).toBe(1);
		expect(eventBus().listeners("chat")).toBe(1);
	});

	test("a closed stream leaves no listener and frees its place", async () => {
		signIn(ada);
		const before = {
			chat: eventBus().listeners("chat"),
			counts: eventBus().listeners("live-counts"),
		};
		const streams = [];
		for (let index = 0; index < streamLimits.perUser; index += 1) {
			const stream = await openStream("chat,live-counts,chat:me");
			await stream.next();
			streams.push(stream);
		}
		expect(eventBus().listeners("chat")).toBe(
			before.chat + streamLimits.perUser
		);
		expect(eventBus().listeners(`chat:${ada.steamId}`)).toBe(
			streamLimits.perUser
		);
		for (const stream of streams) {
			await stream.close();
		}
		await wait(50);
		expect(eventBus().listeners("chat")).toBe(before.chat);
		expect(eventBus().listeners("live-counts")).toBe(before.counts);
		expect(eventBus().listeners(`chat:${ada.steamId}`)).toBe(0);
		expect(openStreamCount()).toBe(0);
		// The places are free again: a full set opens once more.
		for (let index = 0; index < streamLimits.perUser; index += 1) {
			expect((await openStream("chat")).response.status).toBe(200);
		}
	});

	test("a stream ends with the sign-in it was opened with", async () => {
		streamTuning.signInMs = 15;
		signIn(null);
		await openStream("chat");
		signInStaff("admin", new Date());
		const staff = await openStream("tickets");
		expect(staff.response.status).toBe(200);
		signIn(ada);
		await openStream("chat,chat:me");
		// Every stream reads the session the test signs in: ada's stays, the
		// admin's ends, and a guest's never had one to lose.
		await wait(80);
		expect(openStreamCount(admin.id)).toBe(0);
		expect(openStreamCount(ada.id)).toBe(1);
		signIn(null);
		await wait(80);
		expect(openStreamCount(ada.id)).toBe(0);
		expect(eventBus().listeners(`chat:${ada.steamId}`)).toBe(0);
		expect(openStreamCount()).toBe(1);
	});

	test("an admin's stream ends when they are no admin any more", async () => {
		streamTuning.signInMs = 15;
		signInStaff("admin", new Date());
		expect((await openStream("tickets")).response.status).toBe(200);
		await wait(80);
		expect(openStreamCount(admin.id)).toBe(1);
		signIn(admin, "user");
		await wait(80);
		expect(openStreamCount(admin.id)).toBe(0);
	});

	test("a refused stream leaves no listener", async () => {
		signIn(null);
		const before = eventBus().listeners("chat");
		await request("/api/renown/events?topics=chat,chat:me");
		await request("/api/renown/events?topics=chat,trade:nobody");
		expect(eventBus().listeners("chat")).toBe(before);
		expect(openStreamCount()).toBe(0);
	});

	test("a quiet stream gets a keepalive comment, and none after it closed", async () => {
		streamTuning.heartbeatMs = 15;
		signIn(null);
		const stream = await openStream("chat");
		await stream.next();
		// Reading on drains the comments: no event comes, so it times out.
		const reading = stream.next().catch(() => null);
		await wait(120);
		expect(stream.comments()).toBeGreaterThanOrEqual(2);
		await stream.close();
		await reading;
		expect(eventBus().listeners("chat")).toBe(0);
	});
});
