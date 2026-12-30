import { describe, expect, test } from "bun:test";
import {
	type ChatLine,
	EVENT_READY,
	PARTY_CHAT_EVENTS,
} from "@renown/game-data";

import {
	ada,
	advance,
	ben,
	cal,
	database,
	history,
	noSteam,
	openStream,
	openStreamCount,
	request,
	START,
	said,
	send,
	signIn,
	type TestMerc,
	useChatRoutes,
} from "./chat-routes-harness";

// The party chat (routes/party-chat.ts). Example data only: the mercs, the
// party and the lines below are made up.

useChatRoutes();

const PARTY = "example-party-1";

/** A party of these mercs; each joined at the time given, or at START. */
function partyOf(members: TestMerc[], joinedAt: number[] = []): void {
	const at = new Date(START);
	database.seed("renown_parties", [
		{
			_id: PARTY,
			code: "EXAMPLE2",
			createdAt: at,
			expiresAt: new Date(START + 3_600_000),
			inviteIds: [],
			invites: [],
			leaderId: members[0]?.steamId,
			memberIds: members.map((merc) => merc.steamId),
			members: members.map((merc, index) => ({
				activeAt: at,
				displayName: merc.name,
				image: null,
				joinedAt: new Date(joinedAt[index] ?? START),
				seenAt: at,
				steamId: merc.steamId,
				userId: merc.id,
				wants: [],
			})),
			selection: { missionIds: [], playlistId: "missions" },
			updatedAt: at,
		},
	]);
}

function sayToParty(text: string) {
	return send("POST", "/api/renown/chat/party", { text });
}

async function partyPage(query = ""): Promise<{
	hasOlder: boolean;
	lines: ChatLine[];
	partyId: string | null;
}> {
	const response = await request(`/api/renown/chat/party${query}`);
	expect(response.status).toBe(200);
	return (await response.json()) as Awaited<ReturnType<typeof partyPage>>;
}

/** These mercs in a party made as the site makes one. Answers its id. */
async function realParty(
	lead: TestMerc,
	...others: TestMerc[]
): Promise<string> {
	signIn(lead);
	const created = await send("POST", "/api/renown/party/create", {});
	const party = created.data.party as { code: string; id: string };
	for (const merc of others) {
		signIn(merc);
		const joined = await send("POST", "/api/renown/party/join", {
			code: party.code,
		});
		expect(joined.response.status).toBe(200);
	}
	return party.id;
}

describe("Party chat", () => {
	test("a guest and an account with no Steam ID cannot use it", async () => {
		expect((await request("/api/renown/chat/party")).status).toBe(401);
		expect((await sayToParty("hello")).response.status).toBe(401);
		signIn(noSteam);
		expect((await sayToParty("hello")).response.status).toBe(409);
	});

	test("a merc in no party reads nothing and cannot write", async () => {
		signIn(ada);
		expect(await partyPage()).toEqual({
			hasOlder: false,
			lines: [],
			partyId: null,
		});
		const { data, response } = await sayToParty("anyone here?");
		expect(response.status).toBe(409);
		expect(data.error).toBe("You are not in a party");
		expect(database.documents("renown_party_chat_lines")).toHaveLength(0);
	});

	test("members read each other's lines; nobody else does, and global chat stays apart", async () => {
		partyOf([ada, ben]);
		signIn(ada);
		const { data, response } = await sayToParty("push the bomb left");
		expect(response.status).toBe(201);
		expect((data.line as ChatLine).author?.steamId).toBe(ada.steamId);

		signIn(ben);
		const page = await partyPage();
		expect(page.partyId).toBe(PARTY);
		expect(page.lines.map((line) => line.text)).toEqual(["push the bomb left"]);

		signIn(cal);
		expect((await partyPage()).lines).toEqual([]);
		expect((await history()).lines).toEqual([]);
	});

	test("a new line reaches members over the party's topic, and never a stranger", async () => {
		partyOf([ada, ben]);
		signIn(ben);
		const stream = await openStream(`party:${PARTY}`);
		expect(stream.response.status).toBe(200);

		signIn(ada);
		await sayToParty("ready when you are");
		const event = await stream.nextOf(PARTY_CHAT_EVENTS.line);
		expect((event.data as ChatLine).text).toBe("ready when you are");

		// A stranger's stream goes on without the party's topic: the global
		// chat on it still arrives, the party's line never does.
		signIn(cal);
		const outside = await openStream(`chat,party:${PARTY}`);
		expect(outside.response.status).toBe(200);
		signIn(ada);
		advance(3000);
		expect((await sayToParty("only for us")).response.status).toBe(201);
		advance(3000);
		const global = await send("POST", "/api/renown/chat", {
			text: "hello all",
		});
		expect(global.response.status).toBe(201);
		for (;;) {
			const seen = await outside.next();
			expect(seen.type).not.toBe(PARTY_CHAT_EVENTS.line);
			if (seen.type === "chat.line") {
				break;
			}
		}
	});

	test("a merc who joins later does not see what was said before", async () => {
		partyOf([ada]);
		signIn(ada);
		await sayToParty("before anyone came");
		advance(60_000);
		partyOf([ada, ben], [START, START + 60_000]);
		advance(1000);
		await sayToParty("welcome in");

		signIn(ben);
		const page = await partyPage();
		expect(page.lines.map((line) => line.text)).toEqual(["welcome in"]);
		signIn(ada);
		expect((await partyPage()).lines).toHaveLength(2);
	});

	test("the same line twice in a row is refused", async () => {
		partyOf([ada, ben]);
		signIn(ada);
		expect((await sayToParty("go go go")).response.status).toBe(201);
		advance(5000);
		const { data, response } = await sayToParty("go go go");
		expect(response.status).toBe(400);
		expect(data.error).toBe("You just said that");
	});
});

describe("A live stream ends with the membership", () => {
	test("a removed merc's stream closes, and their next one has the other topics", async () => {
		const partyId = await realParty(ada, ben);
		signIn(ben);
		const before = await openStream(`chat,party:${partyId}`);
		signIn(ada);
		const leads = await openStream(`party:${partyId}`);
		await leads.nextOf(EVENT_READY);
		await said("hello all");
		const { id: lastEventId } = await before.nextOf("chat.line");

		const kicked = await send("POST", "/api/renown/party/kick", {
			steamId: ben.steamId,
		});
		expect(kicked.response.status).toBe(200);
		await expect(before.nextOf(PARTY_CHAT_EVENTS.line)).rejects.toThrow(
			"The stream closed"
		);
		expect(openStreamCount(ben.id)).toBe(0);

		advance(3000);
		expect((await sayToParty("only for us")).response.status).toBe(201);
		advance(3000);
		await said("still open to all");
		// The one who stayed kept their stream.
		const own = await leads.nextOf(PARTY_CHAT_EVENTS.line);
		expect((own.data as ChatLine).text).toBe("only for us");

		// The browser connects again by itself, with the same topics.
		signIn(ben);
		const after = await openStream(`chat,party:${partyId}`, { lastEventId });
		expect(after.response.status).toBe(200);
		for (;;) {
			const seen = await after.next();
			expect(seen.type).not.toBe(PARTY_CHAT_EVENTS.line);
			if (seen.type === "chat.line") {
				expect((seen.data as ChatLine).text).toBe("still open to all");
				break;
			}
		}
	});

	test("a merc who leaves takes their stream with them, not the others'", async () => {
		const partyId = await realParty(ada, ben);
		signIn(ada);
		const stays = await openStream(`party:${partyId}`);
		signIn(ben);
		const leaves = await openStream(`party:${partyId}`);
		await leaves.nextOf(EVENT_READY);
		const left = await send("POST", "/api/renown/party/leave", {});
		expect(left.response.status).toBe(200);
		await expect(leaves.next()).rejects.toThrow("The stream closed");

		signIn(ada);
		await sayToParty("just me now");
		const line = await stays.nextOf(PARTY_CHAT_EVENTS.line);
		expect((line.data as ChatLine).text).toBe("just me now");
	});

	test("a party that ends closes the streams on it", async () => {
		const partyId = await realParty(ada);
		const stream = await openStream(`party:${partyId}`);
		await stream.nextOf(EVENT_READY);
		const left = await send("POST", "/api/renown/party/leave", {});
		expect(left.response.status).toBe(200);
		await expect(stream.next()).rejects.toThrow("The stream closed");
	});
});
