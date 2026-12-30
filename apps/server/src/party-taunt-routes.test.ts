import { beforeEach, describe, expect, test } from "bun:test";
import { PARTY_TAUNT_EVENT, PARTY_TAUNT_JOIN_MS } from "@renown/game-data";

import {
	ada,
	advance,
	ben,
	cal,
	database,
	noSteam,
	openStream,
	START,
	send,
	signIn,
	type TestMerc,
	useChatRoutes,
} from "./chat-routes-harness";

// A member's taunt in the squad lineup (routes/party-taunt.ts). Example data
// only.

useChatRoutes();

const { forgetPartyTaunts } = await import("./routes/party-taunt");

const PARTY = "example-party-taunt";

beforeEach(() => forgetPartyTaunts());

function partyOf(members: TestMerc[]): void {
	const at = new Date(START);
	database.seed("renown_parties", [
		{
			_id: PARTY,
			code: "EXAMPLE4",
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

/** What the merc's TF2 backpack held at the last Steam read. */
function backpackOf(merc: TestMerc, taunts: string[], hidden = false): void {
	database.seed("renown_tf_loadouts", [
		{
			_id: merc.steamId,
			steam: {
				classes: {},
				private: hidden,
				readAt: new Date(START),
				taunts,
			},
		},
	]);
}

async function taunt(tauntId: string, partner?: TestMerc): Promise<number> {
	const { response } = await send("POST", "/api/renown/party/taunt", {
		tauntId,
		...(partner ? { with: partner.steamId } : {}),
	});
	return response.status;
}

describe("Party taunts", () => {
	test("take a Steam merc in a party, and a taunt there is", async () => {
		expect(await taunt("weapon")).toBe(401);
		signIn(noSteam);
		expect(await taunt("weapon")).toBe(409);
		signIn(ada);
		expect(await taunt("weapon")).toBe(409);
		partyOf([ada, ben]);
		expect(await taunt("weapon")).toBe(200);
		expect(await taunt("made-up")).toBe(400);
	});

	test("reach the party, and only for a taunt the merc has", async () => {
		partyOf([ada, ben]);
		signIn(ben);
		const stream = await openStream(`party:${PARTY}`);
		signIn(ada);
		expect(await taunt("schadenfreude")).toBe(403);
		backpackOf(ada, ["taunt-schadenfreude"]);
		expect(await taunt("schadenfreude")).toBe(200);
		expect((await stream.nextOf(PARTY_TAUNT_EVENT)).data).toEqual({
			steamId: ada.steamId,
			tauntId: "schadenfreude",
		});
	});

	test("a backpack that is private gives none", async () => {
		partyOf([ada, ben]);
		backpackOf(ada, ["taunt-schadenfreude"], true);
		signIn(ada);
		expect(await taunt("schadenfreude")).toBe(403);
	});

	test("a partner taunt can be joined for a while, without owning it", async () => {
		partyOf([ada, ben]);
		backpackOf(ada, ["taunt-conga"]);
		signIn(ben);
		const stream = await openStream(`party:${PARTY}`);
		expect(await taunt("conga", ada)).toBe(409);

		signIn(ada);
		expect(await taunt("conga")).toBe(200);
		expect(await taunt("conga", ada)).toBe(409);
		await stream.nextOf(PARTY_TAUNT_EVENT);

		signIn(ben);
		expect(await taunt("conga")).toBe(403);
		expect(await taunt("kazotsky-kick", ada)).toBe(409);
		expect(await taunt("conga", ada)).toBe(200);
		expect((await stream.nextOf(PARTY_TAUNT_EVENT)).data).toEqual({
			steamId: ben.steamId,
			tauntId: "conga",
			with: ada.steamId,
		});
		advance(PARTY_TAUNT_JOIN_MS + 1);
		expect(await taunt("conga", ada)).toBe(409);
	});

	test("one where the two touch takes one partner", async () => {
		partyOf([ada, ben, cal]);
		backpackOf(ada, ["taunt-high-five", "taunt-conga"]);
		signIn(ada);
		expect(await taunt("high-five")).toBe(200);
		signIn(ben);
		expect(await taunt("high-five", ada)).toBe(200);
		signIn(cal);
		expect(await taunt("high-five", ada)).toBe(409);

		signIn(ada);
		expect(await taunt("conga")).toBe(200);
		signIn(ben);
		expect(await taunt("conga", ada)).toBe(200);
		signIn(cal);
		expect(await taunt("conga", ada)).toBe(200);
	});

	test("is over when the one who started it has left the party", async () => {
		partyOf([ada, ben]);
		backpackOf(ada, ["taunt-high-five"]);
		signIn(ada);
		expect(await taunt("high-five")).toBe(200);
		partyOf([ben]);
		signIn(ben);
		expect(await taunt("high-five", ada)).toBe(409);
	});

	test("nobody outside the party can join it", async () => {
		partyOf([ada, ben]);
		backpackOf(ada, ["taunt-conga"]);
		signIn(ada);
		expect(await taunt("conga")).toBe(200);
		signIn(cal);
		expect(await taunt("conga", ada)).toBe(409);
	});

	test("a page in a loop is held back", async () => {
		partyOf([ada, ben]);
		signIn(ada);
		let last = 200;
		for (let sent = 0; sent < 11; sent += 1) {
			last = await taunt("weapon");
		}
		expect(last).toBe(429);
		advance(10_001);
		expect(await taunt("weapon")).toBe(200);
	});
});
