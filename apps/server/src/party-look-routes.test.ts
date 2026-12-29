import { beforeEach, describe, expect, test } from "bun:test";
import {
	PARTY_CHAT_EVENTS,
	PARTY_LOOK_EVENT,
	type PartyLookEvent,
} from "@renown/game-data";

import {
	ada,
	advance,
	ben,
	cal,
	database,
	eventBus,
	noSteam,
	openStream,
	START,
	send,
	signIn,
	type TestMerc,
	useChatRoutes,
} from "./chat-routes-harness";

// Where a member's merc looks (routes/party-look.ts). Example data only.

useChatRoutes();

const { forgetPartyLooks } = await import("./routes/party-look");

const PARTY = "example-party-look";

beforeEach(() => forgetPartyLooks());

function partyOf(members: TestMerc[]): void {
	const at = new Date(START);
	database.seed("renown_parties", [
		{
			_id: PARTY,
			code: "EXAMPLE3",
			createdAt: at,
			expiresAt: new Date(START + 3_600_000),
			inviteIds: [],
			invites: [],
			leaderId: members[0]?.steamId,
			memberIds: members.map((merc) => merc.steamId),
			members: members.map((merc) => ({
				activeAt: at,
				displayName: merc.name,
				image: null,
				joinedAt: at,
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

function lookAt(look: unknown) {
	return send("POST", "/api/renown/party/look", { look });
}

describe("Party looks", () => {
	test("take a Steam merc in a party, and a real direction", async () => {
		expect((await lookAt(null)).response.status).toBe(401);
		signIn(noSteam);
		expect((await lookAt(null)).response.status).toBe(409);
		signIn(ada);
		expect((await lookAt(null)).response.status).toBe(409);
		partyOf([ada, ben]);
		expect((await lookAt(null)).response.status).toBe(200);
		expect((await lookAt({ pitch: 0, yaw: 90 })).response.status).toBe(400);
		expect((await lookAt("left")).response.status).toBe(400);
	});

	test("reach the party at once, and never a stranger", async () => {
		partyOf([ada, ben]);
		signIn(ben);
		const stream = await openStream(`party:${PARTY}`);
		signIn(cal);
		const outside = await openStream(`chat,party:${PARTY}`);

		signIn(ada);
		await lookAt({ pitch: 5, yaw: -20 });
		const event = await stream.nextOf(PARTY_LOOK_EVENT);
		expect(event.data as PartyLookEvent).toEqual({
			look: { pitch: 5, yaw: -20 },
			steamId: ada.steamId,
		});

		await send("POST", "/api/renown/chat", { text: "hello all" });
		for (;;) {
			const seen = await outside.next();
			expect(seen.type).not.toBe(PARTY_LOOK_EVENT);
			if (seen.type === "chat.line") {
				break;
			}
		}
	});

	test("are never kept, so they push nothing out of what a stream resumes", async () => {
		partyOf([ada, ben]);
		signIn(ada);
		await send("POST", "/api/renown/chat/party", { text: "first" });
		const before = eventBus().lastId;
		await lookAt({ pitch: 0, yaw: 10 });
		expect(eventBus().lastId).toBe(before);

		await send("POST", "/api/renown/chat/party", { text: "too soon" });
		advance(5000);
		await send("POST", "/api/renown/chat/party", { text: "second" });
		signIn(ben);
		const stream = await openStream(`party:${PARTY}`, {
			lastEventId: String(before),
		});
		await stream.next();
		expect((await stream.next()).type).toBe(PARTY_CHAT_EVENTS.line);
	});

	test("a page in a loop is held back", async () => {
		partyOf([ada, ben]);
		signIn(ada);
		let last = 200;
		for (let sent = 0; sent < 51; sent += 1) {
			last = (await lookAt(null)).response.status;
		}
		expect(last).toBe(429);
		advance(5001);
		expect((await lookAt(null)).response.status).toBe(200);
	});
});