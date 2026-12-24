import { afterEach, describe, expect, test } from "bun:test";
import { CHAT_EVENTS, CHAT_TEXT_MAX } from "@renown/game-data";

import {
	ada,
	admin,
	advance,
	ben,
	database,
	eventBus,
	heartbeat,
	history,
	openStream,
	request,
	START,
	said,
	send,
	signIn,
	syncToken,
	useChatRoutes,
} from "./chat-routes-harness";

// The game servers' bridge to the chat: a `!g` line posted by the plugin
// and the request each server holds for the others' lines. Example data.

const { chatGameTuning, endHeldChatPolls, heldChatPolls } = await import(
	"./chat/chat-game"
);
const HOLD_MS = chatGameTuning.holdMs;

useChatRoutes();
afterEach(() => {
	chatGameTuning.holdMs = HOLD_MS;
});

const TOKEN = { authorization: `Bearer ${syncToken}` };
const SERVER = "teufort-01";
const OTHER = "expeditions-01";

interface GamePage {
	last: string;
	lines: {
		id: string;
		name: string;
		nameColor?: string;
		source: string;
		system: boolean;
		text: string;
		title?: string;
		titleColor?: string;
	}[];
}

function gameSay(
	text: string,
	overrides: Record<string, unknown> = {},
	headers: Record<string, string> = TOKEN
) {
	return send(
		"POST",
		"/api/renown/server-chat",
		{
			classId: "heavy",
			name: ben.name,
			serverId: SERVER,
			steamId: ben.steamId,
			text,
			...overrides,
		},
		headers
	);
}

function poll(
	query: string,
	init: { headers?: Record<string, string>; signal?: AbortSignal } = {}
): Promise<Response> {
	return request(`/api/renown/server-chat/poll?${query}`, {
		headers: init.headers ?? TOKEN,
		signal: init.signal,
	});
}

/** The id a server that just started reads after. */
async function startId(serverId = SERVER): Promise<string> {
	const response = await poll(`serverId=${serverId}`);
	expect(response.status).toBe(200);
	const page = (await response.json()) as GamePage;
	expect(page.lines).toEqual([]);
	return page.last;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("Chat game bridge: who may", () => {
	test("both routes need the sync token, as the other game server routes do", async () => {
		// A signed-in admin's session is not a game server.
		signIn(admin, "admin");
		const without: Record<string, string>[] = [
			{},
			{ authorization: "Bearer wrong-token-wrong-token-wrong-token" },
			{ authorization: syncToken },
		];
		for (const headers of without) {
			expect((await gameSay("hello", {}, headers)).response.status).toBe(503);
			expect(
				(await poll(`serverId=${SERVER}&after=${START}0000`, { headers }))
					.status
			).toBe(503);
		}
		expect(database.documents("renown_chat_lines")).toHaveLength(0);
		expect(heldChatPolls()).toBe(0);
	});

	test("a server that is not on the allow-list is refused", async () => {
		const line = await gameSay("hello", { serverId: "rogue-01" });
		expect(line.response.status).toBe(403);
		expect((await poll("serverId=rogue-01")).status).toBe(403);
		expect((await poll("")).status).toBe(403);
		expect(database.documents("renown_chat_lines")).toHaveLength(0);
	});

	test("a line needs the known fields and a real Steam ID", async () => {
		for (const overrides of [
			{ steamId: "ben" },
			{ steamId: { $ne: "" } },
			{ classId: "robot" },
			{ text: 5 },
			{ role: "admin" },
			{ source: { kind: "web" } },
			{ local: false },
			// A look is hex colours and a short plain title, nothing else.
			{ nameColor: "#FF4040" },
			{ nameColor: "team" },
			{ titleColor: "FFD70" },
			{ title: "" },
			{ title: "x".repeat(49) },
			{ title: "\u0007FF0000Boss" },
			{ look: { nameColor: "FF4040" } },
		]) {
			const { response } = await gameSay("hello", overrides);
			expect(`${JSON.stringify(overrides)} ${response.status}`).toBe(
				`${JSON.stringify(overrides)} 400`
			);
		}
		expect(database.documents("renown_chat_lines")).toHaveLength(0);
	});
});

describe("Chat game bridge: a line from a game", () => {
	test("it joins the chat with the server's name from its heartbeat", async () => {
		await heartbeat({ players: 3 });
		signIn(null);
		const stream = await openStream("chat");
		const { data, response } = await gameSay("Need a Medic on wave 6");
		expect(response.status).toBe(201);
		expect(response.headers.get("cache-control")).toBe("no-store");
		expect(data.line).toEqual({
			id: expect.stringMatching(/^[0-9]{17}$/),
			name: ben.name,
			source: "Example Missions 01",
			system: false,
			text: "Need a Medic on wave 6",
		});
		const pushed = await stream.nextOf(CHAT_EVENTS.line);
		expect(pushed.data).toMatchObject({
			author: { avatar: null, name: ben.name, steamId: ben.steamId },
			badges: { classId: "heavy", role: null },
			source: {
				classId: "heavy",
				kind: "server",
				label: "Example Missions 01",
				map: "mvm_decoy",
				serverId: SERVER,
			},
			text: "Need a Medic on wave 6",
		});
		expect((await history()).lines).toHaveLength(1);
	});

	test("a private server is not named: not by a line from it, not by a badge", async () => {
		// The site leaves a private server out of every list (server-access-store.ts).
		await heartbeat({ players: 2 });
		database.seed("renown_server_access", [
			{ _id: SERVER, allow: [ada.steamId, ben.steamId], private: true },
		]);
		database.seed("renown_live_matches", [
			{
				_id: SERVER,
				label: "Example Missions 01",
				players: [],
				steamIds: [ada.steamId],
				syncedAt: new Date(START),
			},
		]);
		const fromGame = await gameSay("gg from a private server");
		expect(fromGame.response.status).toBe(201);
		expect(fromGame.data.line).toMatchObject({ source: "Private server" });
		// Ada plays there and writes on the site.
		signIn(ada);
		const fromSite = await said("back in a moment");
		expect(fromSite.badges?.inGame).toBeNull();
		const sent = JSON.stringify((await history()).lines);
		expect(sent).not.toContain("Example Missions 01");
		expect(sent).not.toContain("mvm_decoy");

		// On a public server both are shown.
		database.seed("renown_server_access", []);
		advance(61_000);
		const open = await gameSay("gg from a public server");
		expect(open.data.line).toMatchObject({ source: "Example Missions 01" });
		database.seed("renown_live_matches", [
			{
				_id: SERVER,
				label: "Example Missions 01",
				players: [],
				steamIds: [ada.steamId],
				syncedAt: new Date(START + 61_000),
			},
		]);
		const shown = await said("and I am back");
		expect(shown.badges?.inGame).toEqual({
			label: "Example Missions 01",
			serverId: SERVER,
		});
	});

	test("the text takes the same cleaning, length and word filter as on the site", async () => {
		const clean = await gameSay(
			"\u0007FF0000{gold}you r3tard <b>bold</b>\nsecond row"
		);
		expect(clean.response.status).toBe(201);
		// One row for the game; the chat keeps the line break.
		expect((clean.data.line as { text: string }).text).toBe(
			"you ****** <b>bold</b> second row"
		);
		expect((await history()).lines[0]?.text).toBe(
			"you ****** <b>bold</b>\nsecond row"
		);
		advance(3000);
		const long = await gameSay("x".repeat(CHAT_TEXT_MAX + 1));
		expect(long.response.status).toBe(400);
		expect(long.data.reason).toBe("invalid");
		const empty = await gameSay("{red}  ");
		expect(empty.response.status).toBe(400);
		// A name is cleaned and cut too.
		advance(3000);
		const named = await gameSay("hi", {
			name: `{red}\u0007FF0000${"N".repeat(80)}`,
		});
		expect((named.data.line as { name: string }).name).toBe("N".repeat(32));
	});

	test("the rate limit is one for the site and the game together", async () => {
		signIn(ben);
		await said("from the site");
		const fast = await gameSay("from the game");
		expect(fast.response.status).toBe(429);
		expect(fast.data).toMatchObject({ reason: "rate", retryAfterSeconds: 2 });
		advance(2000);
		expect((await gameSay("from the game")).response.status).toBe(201);
		advance(1000);
		expect((await gameSay("again", { serverId: OTHER })).response.status).toBe(
			429
		);
	});

	test("a muted and a banned merc are refused over the bridge too", async () => {
		signIn(admin, "admin");
		await send("POST", "/api/renown/chat/mod/mutes", {
			minutes: 10,
			reason: "Spam",
			steamId: ben.steamId,
		});
		signIn(null);
		const muted = await gameSay("hello");
		expect(muted.response.status).toBe(403);
		expect(muted.data).toMatchObject({
			error: "You are muted in chat",
			mute: { by: "Admin", reason: "Spam" },
			reason: "muted",
		});
		// From another server as well: the mute is the merc's, not the server's.
		expect((await gameSay("hello", { serverId: OTHER })).response.status).toBe(
			403
		);
		signIn(admin, "admin");
		await send("POST", "/api/renown/chat/mod/mutes", {
			minutes: null,
			reason: "Slurs",
			steamId: ben.steamId,
		});
		signIn(null);
		advance(40 * 86_400_000);
		const banned = await gameSay("hello");
		expect(banned.response.status).toBe(403);
		expect(banned.data.error).toBe("You are banned from chat");
		expect(database.documents("renown_chat_lines")).toHaveLength(0);
		// Another merc on the same server writes as before.
		expect(
			(await gameSay("hello", { name: ada.name, steamId: ada.steamId }))
				.response.status
		).toBe(201);
	});
});

describe("Chat game bridge: the held request", () => {
	test("a server that just started is told where to read from, and gets no old lines", async () => {
		// An empty chat: an id just before now, so the first line comes after.
		const empty = await startId();
		expect(empty).toMatch(/^[0-9]{17}$/);
		signIn(ada);
		const first = await said("the first line");
		// With lines in the chat a server starts after the newest one.
		expect(await startId()).toBe(first.id);
		expect(first.id > empty).toBe(true);
		const page = (await (
			await poll(`serverId=${SERVER}&after=${empty}`)
		).json()) as GamePage;
		expect(page.lines.map((line) => line.text)).toEqual(["the first line"]);
		expect(page.last).toBe(first.id);
	});

	test("lines written while the server asked are answered at once, its own left out", async () => {
		const after = await startId();
		signIn(ada);
		advance(10);
		const web = await said("from the\nsite");
		advance(10);
		await gameSay("from this server");
		advance(10);
		const { data } = await gameSay("from the other server", {
			name: admin.name,
			serverId: OTHER,
			steamId: admin.steamId,
		});
		const response = await poll(`serverId=${SERVER}&after=${after}`);
		expect(response.headers.get("cache-control")).toBe("no-store");
		const page = (await response.json()) as GamePage;
		expect(page.lines).toEqual([
			{
				id: web.id,
				name: ada.name,
				source: "Web",
				system: false,
				text: "from the site",
			},
			{
				id: (data.line as { id: string }).id,
				name: admin.name,
				source: OTHER,
				system: false,
				text: "from the other server",
			},
		]);
		expect(page.last).toBe((data.line as { id: string }).id);
		// Nothing private rides along.
		expect(JSON.stringify(page)).not.toContain(ada.steamId);
	});

	test("a line keeps its writer's look for the other servers, not for the site", async () => {
		const after = await startId(OTHER);
		const look = {
			nameColor: "B8383B",
			title: "Robot Wrecker",
			titleColor: "CF6A32",
		};
		advance(10);
		// The server it was written on prints the answer, with the same look.
		const { data, response } = await gameSay("drawn like local chat", look);
		expect(response.status).toBe(201);
		expect(data.line).toMatchObject(look);
		advance(10);
		// An older plugin sends no look, and gets the line as before.
		const plain = await gameSay("from an older server", {
			name: admin.name,
			steamId: admin.steamId,
		});
		expect(plain.response.status).toBe(201);
		const page = (await (
			await poll(`serverId=${OTHER}&after=${after}`)
		).json()) as GamePage;
		expect(page.lines).toEqual([
			{
				...look,
				id: (data.line as { id: string }).id,
				name: ben.name,
				source: SERVER,
				system: false,
				text: "drawn like local chat",
			},
			{
				id: (plain.data.line as { id: string }).id,
				name: admin.name,
				source: SERVER,
				system: false,
				text: "from an older server",
			},
		]);
		expect(JSON.stringify((await history()).lines)).not.toContain("B8383B");
	});

	test("with nothing to say the request is held until a line is written", async () => {
		const after = await startId();
		let answered = false;
		const held = poll(`serverId=${SERVER}&after=${after}`).then((response) => {
			answered = true;
			return response.json() as Promise<GamePage>;
		});
		await wait(40);
		expect(answered).toBe(false);
		expect(heldChatPolls()).toBe(1);
		// A held request is a server, not a merc in the chat.
		expect(eventBus().listeners("chat")).toBe(0);
		// The server's own line does not answer it either.
		advance(10);
		await gameSay("from this server");
		await wait(40);
		expect(answered).toBe(false);
		signIn(ada);
		advance(10);
		const line = await said("hello servers");
		const page = await held;
		expect(page.lines.map((entry) => entry.text)).toEqual(["hello servers"]);
		expect(page.last).toBe(line.id);
		expect(heldChatPolls()).toBe(0);
	});

	test("a merc's match chat shows on the site, and no other server prints it", async () => {
		chatGameTuning.holdMs = 30;
		const after = await startId(OTHER);
		const { data, response } = await gameSay("nice shot", { local: true });
		expect(response.status).toBe(201);
		const id = (data.line as { id: string }).id;
		expect((await history()).lines.at(-1)).toMatchObject({
			id,
			source: { kind: "server", local: true, serverId: SERVER },
			text: "nice shot",
		});
		const page = (await (
			await poll(`serverId=${OTHER}&after=${after}`)
		).json()) as GamePage;
		expect(page).toEqual({ last: id, lines: [] });
	});

	test("a held request answers empty after the hold time, and is let go", async () => {
		chatGameTuning.holdMs = 30;
		const after = await startId();
		const page = (await (
			await poll(`serverId=${SERVER}&after=${after}`)
		).json()) as GamePage;
		expect(page).toEqual({ last: after, lines: [] });
		expect(heldChatPolls()).toBe(0);
	});

	test("an API that stops answers every held request at once, empty", async () => {
		const after = await startId();
		const held = poll(`serverId=${SERVER}&after=${after}`);
		await wait(20);
		expect(heldChatPolls()).toBe(1);
		endHeldChatPolls();
		expect(await (await held).json()).toEqual({ last: after, lines: [] });
	});

	test("one held request per server: a new one ends the old, and a server that hangs up is let go", async () => {
		const after = await startId();
		const first = poll(`serverId=${SERVER}&after=${after}`);
		await wait(20);
		const hangUp = new AbortController();
		const second = poll(`serverId=${SERVER}&after=${after}`, {
			signal: hangUp.signal,
		});
		expect(((await (await first).json()) as GamePage).lines).toEqual([]);
		await wait(20);
		expect(heldChatPolls()).toBe(1);
		// Another server holds its own.
		const others = poll(`serverId=${OTHER}&after=${after}`);
		await wait(20);
		expect(heldChatPolls()).toBe(2);
		hangUp.abort();
		await second.catch(() => null);
		await wait(20);
		expect(heldChatPolls()).toBe(1);
		signIn(ada);
		advance(10);
		await said("to whoever still listens");
		expect(((await (await others).json()) as GamePage).lines).toHaveLength(1);
		expect(heldChatPolls()).toBe(0);
	});

	test("an id that is not one is refused", async () => {
		for (const after of ["abc", "1", '{"$gt":""}']) {
			expect((await poll(`serverId=${SERVER}&after=${after}`)).status).toBe(
				400
			);
		}
		expect(heldChatPolls()).toBe(0);
	});
});
