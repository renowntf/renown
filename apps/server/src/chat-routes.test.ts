import { describe, expect, test } from "bun:test";
import { CHAT_PAGE_SIZE, CHAT_TEXT_MAX } from "@renown/game-data";

import {
	ada,
	advance,
	ben,
	cal,
	database,
	downCollections,
	history,
	noSteam,
	request,
	START,
	said,
	say,
	send,
	setSession,
	signIn,
	useChatRoutes,
} from "./chat-routes-harness";
import { CLIENT_IP_HEADER } from "./lib/client-ip";

// Example data only: the mercs and lines below are made up.

useChatRoutes();

describe("Global chat: who may write", () => {
	test("a guest reads the chat and cannot write", async () => {
		signIn(ada);
		await said("first line");
		signIn(null);
		const page = await history();
		expect(page.lines.map((line) => line.text)).toEqual(["first line"]);
		expect(page.me).toBeNull();

		const { data, response } = await say("hello");
		expect(response.status).toBe(401);
		expect(data.reason).toBe("guest");
		expect(response.headers.get("cache-control")).toContain("no-store");
		expect(database.documents("renown_chat_lines")).toHaveLength(1);
	});

	test("an account with no Steam ID reads and cannot write", async () => {
		signIn(noSteam);
		const { data, response } = await say("hello");
		expect(response.status).toBe(409);
		expect(data).toMatchObject({
			code: "STEAM_REQUIRED",
			feature: "chat",
			reason: "no-steam",
		});
		const page = await history();
		expect(page.me).toMatchObject({ canPost: false, steamId: null });
		expect(database.documents("renown_chat_lines")).toHaveLength(0);
	});

	test("a Steam merc writes a line with their name, source and badges", async () => {
		database.seed("renown_server_progress", [
			{
				steamId: ada.steamId,
				syncedAt: new Date(START - 60_000),
				xp: { career: 26_250 },
			},
		]);
		database.seed("renown_player_classes", [
			{ _id: ada.steamId, played: { at: new Date(START), classId: "medic" } },
		]);
		signIn(ada, "admin");
		const line = await said("Need a Medic?");
		expect(line).toMatchObject({
			author: { avatar: null, name: ada.name, steamId: ada.steamId },
			kind: "player",
			mentions: [],
			replyTo: null,
			source: { kind: "web" },
			system: null,
			text: "Need a Medic?",
		});
		expect(line.badges).toMatchObject({
			classId: "medic",
			inGame: null,
			level: 32,
			role: "admin",
		});
		expect(line.id).toMatch(/^[0-9]{17}$/);
		const me = (await history()).me;
		expect(me).toMatchObject({
			canPost: true,
			handle: "ExampleSaxton",
			moderator: true,
			mute: null,
			steamId: ada.steamId,
		});
	});

	test("only a picture on Steam's own hosts goes out with a line", async () => {
		// An account's picture is the account owner's to set. Every reader's
		// browser loads a line's picture, so any other host would learn who
		// reads the chat.
		const pictures: [string | null, string | null][] = [
			[
				"https://avatars.steamstatic.com/example_medium.jpg",
				"https://avatars.steamstatic.com/example_medium.jpg",
			],
			["https://pictures.example/who-reads.png", null],
			["http://avatars.steamstatic.com/example_medium.jpg", null],
			["https://avatars.steamstatic.com.pictures.example/a.jpg", null],
			["javascript:alert(1)", null],
			[null, null],
		];
		for (const [index, [image, shown]] of pictures.entries()) {
			setSession({ user: { id: ada.id, image, name: ada.name } });
			const line = await said(`picture ${index}`);
			expect(line.author?.avatar ?? null).toBe(shown);
			advance(5000);
		}
		const sent = (await history()).lines.map((line) => line.author?.avatar);
		expect(sent.filter(Boolean)).toEqual([
			"https://avatars.steamstatic.com/example_medium.jpg",
		]);
	});

	test("a request another site made the browser send is refused", async () => {
		signIn(ada);
		const { response } = await say(
			"hello",
			{},
			{ origin: "https://evil.example" }
		);
		expect(response.status).toBe(403);
		expect(database.documents("renown_chat_lines")).toHaveLength(0);
	});

	test("a line must be JSON with only the known fields", async () => {
		signIn(ada);
		const plain = await request("/api/renown/chat", {
			body: "text=hello",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			method: "POST",
		});
		expect(plain.status).toBe(415);
		const extra = await say("hello", { author: { steamId: ben.steamId } });
		expect(extra.response.status).toBe(400);
		expect(extra.data.reason).toBe("invalid");
		expect(database.documents("renown_chat_lines")).toHaveLength(0);
	});
});

describe("Global chat: what a line may hold", () => {
	test("an empty line and a line over the limit are refused", async () => {
		signIn(ada);
		const empty = await say("   \n ");
		expect(empty.response.status).toBe(400);
		expect(empty.data.reason).toBe("invalid");
		const long = await say("x".repeat(CHAT_TEXT_MAX + 1));
		expect(long.response.status).toBe(400);
		expect(long.data.error).toContain(String(CHAT_TEXT_MAX));
		expect((await said("x".repeat(CHAT_TEXT_MAX))).text).toHaveLength(
			CHAT_TEXT_MAX
		);
	});

	test("colour codes, control and hidden characters are cut", async () => {
		signIn(ada);
		const line = await said(
			"\u0007FF0000red {gold}gold\u0000\u001b[31m ‮evil​ end"
		);
		expect(line.text).toBe("red gold[31m evil end");
	});

	test("markup stays plain text: it is stored and sent as written", async () => {
		signIn(ada);
		const markup = '<img src=x onerror="alert(1)"> <b>bold</b> &lt;';
		const line = await said(markup);
		expect(line.text).toBe(markup);
		const response = await request("/api/renown/chat");
		expect(response.headers.get("content-type")).toContain("application/json");
	});

	test("blocked words are masked, look-alikes too, and ordinary words kept", async () => {
		signIn(ada);
		const line = await said("you r3tard, what a Scunthorpe raccoon");
		expect(line.text).toBe("you ******, what a Scunthorpe raccoon");
	});

	test("the same line twice in a row is refused for a while", async () => {
		signIn(ada);
		await said("gg");
		advance(3000);
		const again = await say("gg");
		expect(again.response.status).toBe(400);
		expect(again.data.error).toBe("You just said that");
		advance(31_000);
		await said("gg");
	});
});

describe("Global chat: how often", () => {
	test("one line per 2 seconds and six per 30 seconds for a merc", async () => {
		signIn(ada);
		await said("line 1");
		const fast = await say("line 2");
		expect(fast.response.status).toBe(429);
		expect(fast.data.reason).toBe("rate");
		expect(fast.data.retryAfterSeconds).toBe(2);
		expect(fast.response.headers.get("retry-after")).toBe("2");
		for (let index = 2; index <= 6; index += 1) {
			advance(2000);
			await said(`line ${index}`);
		}
		advance(2000);
		const seventh = await say("line 7");
		expect(seventh.response.status).toBe(429);
		expect(seventh.data.retryAfterSeconds).toBe(18);
		advance(18_000);
		await said("line 7");
		// A refused line is not kept and does not count.
		expect(database.documents("renown_chat_lines")).toHaveLength(7);
	});

	test("lines sent at the same moment do not get past the limit", async () => {
		signIn(ada);
		const answers = await Promise.all(
			Array.from({ length: 8 }, (_, index) => say(`burst ${index}`))
		);
		const statuses = answers.map(({ response }) => response.status).sort();
		expect(statuses).toEqual([201, 429, 429, 429, 429, 429, 429, 429]);
		expect(database.documents("renown_chat_lines")).toHaveLength(1);
		// A refused line gives its place back: the same line twice is refused
		// as a repeat, and the next line is held only by the first one.
		advance(2000);
		await said("after the burst");
		advance(2000);
		const repeat = await say("after the burst");
		expect(repeat.response.status).toBe(400);
		const next = await say("and one more");
		expect(next.response.status).toBe(201);
	});

	test("one address has its own limit across accounts", async () => {
		const from = { [CLIENT_IP_HEADER]: "203.0.113.77" };
		const mercs = [ada, ben, cal];
		for (const [index, merc] of mercs.entries()) {
			signIn(merc);
			expect((await say(`a${index}`, {}, from)).response.status).toBe(201);
		}
		signIn(ada);
		advance(1000);
		// Ada is still inside her own 2 seconds.
		expect((await say("b", {}, from)).response.status).toBe(429);
		database.seed("account", [
			...database.documents("account"),
			{
				accountId: "76561198000009010",
				providerId: "steam",
				userId: "chat-merc-10",
			},
			{
				accountId: "76561198000009011",
				providerId: "steam",
				userId: "chat-merc-11",
			},
		]);
		signIn({ id: "chat-merc-10", name: "Example Ten" });
		expect((await say("c", {}, from)).response.status).toBe(201);
		// The fifth line from the address inside 2 seconds, by a new account.
		signIn({ id: "chat-merc-11", name: "Example Eleven" });
		const fifth = await say("d", {}, from);
		expect(fifth.response.status).toBe(429);
		expect(fifth.data.reason).toBe("rate");
		// From another address the same merc writes at once.
		expect(
			(await say("d", {}, { [CLIENT_IP_HEADER]: "203.0.113.78" })).response
				.status
		).toBe(201);
	});
});

describe("Global chat: history", () => {
	function seedLines(count: number) {
		database.seed(
			"renown_chat_lines",
			Array.from({ length: count }, (_, index) => ({
				_id: `${String(START + index).padStart(13, "0")}0000`,
				at: new Date(START + index),
				author: { avatar: null, name: ben.name, steamId: ben.steamId },
				badges: null,
				keepUntil: new Date(START + 14 * 86_400_000),
				kind: "player",
				mentions: [],
				replyTo: null,
				source: { kind: "web" },
				system: null,
				text: `line ${index}`,
			}))
		);
	}

	test("the newest page first, older pages by `before`, oldest line first", async () => {
		seedLines(CHAT_PAGE_SIZE + 5);
		const newest = await history();
		expect(newest.lines).toHaveLength(CHAT_PAGE_SIZE);
		expect(newest.hasOlder).toBe(true);
		expect(newest.lines[0]?.text).toBe("line 5");
		expect(newest.lines.at(-1)?.text).toBe(`line ${CHAT_PAGE_SIZE + 4}`);

		const older = await history(`?before=${newest.lines[0]?.id}`);
		expect(older.lines.map((line) => line.text)).toEqual([
			"line 0",
			"line 1",
			"line 2",
			"line 3",
			"line 4",
		]);
		expect(older.hasOlder).toBe(false);
		// No line is on both pages.
		const ids = new Set([...newest.lines, ...older.lines].map((l) => l.id));
		expect(ids.size).toBe(CHAT_PAGE_SIZE + 5);
	});

	test("a page id that is not one is refused, and an outage answers 503", async () => {
		expect((await request("/api/renown/chat?before=abc")).status).toBe(400);
		expect((await request('/api/renown/chat?before={"$gt":""}')).status).toBe(
			400
		);
		downCollections.add("renown_chat_lines");
		expect((await request("/api/renown/chat")).status).toBe(503);
	});
});

describe("Global chat: replies and mentions", () => {
	test("a reply quotes the line and tells its writer", async () => {
		signIn(ben);
		const first = await said("Who has a spare key?");
		signIn(ada);
		const { data } = await say("I do", { replyTo: first.id });
		expect((data.line as { replyTo: unknown }).replyTo).toEqual({
			id: first.id,
			name: ben.name,
			quote: "Who has a spare key?",
		});
		const notices = database
			.documents("renown_notifications")
			.filter((doc) => doc.steamId === ben.steamId);
		expect(notices).toHaveLength(1);
		expect(notices[0]).toMatchObject({
			kind: "chat_mention",
			link: "/?chat=open",
			title: `${ada.name} replied to you`,
		});
	});

	test("a mention names a merc from the chat, never the writer, and tells them once", async () => {
		signIn(ben);
		await said("hello all");
		signIn(ada);
		const line = await said("@ExampleGray and @examplesaxton and @Nobody gg");
		expect(line.mentions).toEqual([ben.steamId]);
		const notices = database.documents("renown_notifications");
		expect(notices).toHaveLength(1);
		expect(notices[0]).toMatchObject({
			body: `${ada.name}: @ExampleGray and @examplesaxton and @Nobody gg`,
			steamId: ben.steamId,
			title: `${ada.name} mentioned you`,
		});
	});

	test("a reply to a line that is gone is a plain line", async () => {
		signIn(ada);
		const { data, response } = await say("still here", {
			replyTo: "17645904000000000",
		});
		expect(response.status).toBe(201);
		expect((data.line as { replyTo: unknown }).replyTo).toBeNull();
	});
});

describe("Global chat: reports", () => {
	test("a merc reports a line once; staff see one report with every reason", async () => {
		signIn(ben);
		const line = await said("buy cheap keys at example dot test");
		signIn(ada);
		const first = await send("POST", "/api/renown/chat/report", {
			lineId: line.id,
			note: "third time today\u0007FF0000",
			reason: "spam",
		});
		expect(first.response.status).toBe(202);
		await send("POST", "/api/renown/chat/report", {
			lineId: line.id,
			reason: "spam",
		});
		signIn(cal);
		await send("POST", "/api/renown/chat/report", {
			lineId: line.id,
			reason: "abuse",
		});
		const reports = database.documents("renown_chat_reports");
		expect(reports).toHaveLength(1);
		expect(reports[0]).toMatchObject({
			_id: line.id,
			note: "third time today",
			reasons: ["spam", "abuse"],
			reporters: [ada.steamId, cal.steamId],
			status: "open",
		});
	});

	test("a guest, an unknown reason, a missing line and the writer are refused", async () => {
		signIn(ben);
		const line = await said("a line");
		const own = await send("POST", "/api/renown/chat/report", {
			lineId: line.id,
			reason: "spam",
		});
		expect(own.response.status).toBe(400);
		signIn(null);
		const guest = await send("POST", "/api/renown/chat/report", {
			lineId: line.id,
			reason: "spam",
		});
		expect(guest.response.status).toBe(401);
		signIn(ada);
		const reason = await send("POST", "/api/renown/chat/report", {
			lineId: line.id,
			reason: "boring",
		});
		expect(reason.response.status).toBe(400);
		const gone = await send("POST", "/api/renown/chat/report", {
			lineId: "17645904000000000",
			reason: "spam",
		});
		expect(gone.response.status).toBe(404);
		expect(database.documents("renown_chat_reports")).toHaveLength(0);
	});

	test("reports have their own limit per merc", async () => {
		signIn(ben);
		const ids: string[] = [];
		for (let index = 0; index < 6; index += 1) {
			ids.push((await said(`line ${index}`)).id);
			advance(5000);
		}
		signIn(ada);
		for (const id of ids.slice(0, 5)) {
			const { response } = await send("POST", "/api/renown/chat/report", {
				lineId: id,
				reason: "spam",
			});
			expect(response.status).toBe(202);
		}
		const sixth = await send("POST", "/api/renown/chat/report", {
			lineId: ids[5],
			reason: "spam",
		});
		expect(sixth.response.status).toBe(429);
		expect(database.documents("renown_chat_reports")).toHaveLength(5);
	});

	test("reports sent at the same moment do not get past the limit", async () => {
		signIn(ben);
		const ids: string[] = [];
		for (let index = 0; index < 8; index += 1) {
			ids.push((await said(`line ${index}`)).id);
			advance(5000);
		}
		signIn(ada);
		const answers = await Promise.all(
			ids.map((lineId) =>
				send("POST", "/api/renown/chat/report", { lineId, reason: "spam" })
			)
		);
		const statuses = answers.map(({ response }) => response.status).sort();
		expect(statuses).toEqual([202, 202, 202, 202, 202, 429, 429, 429]);
		expect(database.documents("renown_chat_reports")).toHaveLength(5);
		// A report that is refused for another reason does not count.
		advance(60_000);
		const gone = await send("POST", "/api/renown/chat/report", {
			lineId: "00000000000000001",
			reason: "spam",
		});
		expect(gone.response.status).toBe(404);
		for (const lineId of ids.slice(0, 5)) {
			const { response } = await send("POST", "/api/renown/chat/report", {
				lineId,
				reason: "abuse",
			});
			expect(response.status).toBe(202);
		}
	});
});
