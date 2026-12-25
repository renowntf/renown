import { describe, expect, test } from "bun:test";

import {
	ada,
	advance,
	ben,
	database,
	history,
	START,
	said,
	say,
	send,
	signIn,
	useChatRoutes,
} from "./chat-routes-harness";

// renown#340: an emote claimed on the season pass is for the chat. The merc
// who claimed it can write it, and nobody else can. Example data only.

useChatRoutes();

/** A claim of the Smissmas pass's Ho Ho Ho, as the wallet keeps it. */
function claimHoHoHo(steamId: string): void {
	database.seed("renown_reward_grants", [
		{
			_id: `example-grant-${steamId}`,
			grantedAt: new Date(START),
			itemId: "pass-smissmas-emote-ho-ho-ho",
			steamId,
		},
	]);
}

describe("Season pass emotes in chat", () => {
	test("the merc who claimed one has it in their list and can write it", async () => {
		claimHoHoHo(ada.steamId);
		signIn(ada);
		expect((await history()).me?.passEmotes).toEqual(["ho_ho_ho"]);
		expect((await said("Merry Smissmas :ho_ho_ho:")).text).toBe(
			"Merry Smissmas :ho_ho_ho:"
		);
	});

	test("a merc who did not claim it cannot write it, and loses no turn", async () => {
		claimHoHoHo(ada.steamId);
		signIn(ben);
		expect((await history()).me?.passEmotes).toEqual([]);
		const { data, response } = await say("hey :ho_ho_ho:");
		expect(response.status).toBe(400);
		expect(data).toEqual({
			error: "The Ho Ho Ho emote is a season pass reward. Claim it first.",
			reason: "invalid",
		});
		expect(database.documents("renown_chat_lines")).toHaveLength(0);
		// The place in the rate limit is given back, and free emotes stay free.
		await said("hey :tank:");
	});

	test("the party chat asks for the same", async () => {
		claimHoHoHo(ada.steamId);
		const at = new Date(START);
		database.seed("renown_parties", [
			{
				_id: "example-party-1",
				expiresAt: new Date(START + 3_600_000),
				leaderId: ada.steamId,
				memberIds: [ada.steamId, ben.steamId],
				members: [ada, ben].map((merc) => ({
					displayName: merc.name,
					joinedAt: at,
					steamId: merc.steamId,
					userId: merc.id,
				})),
			},
		]);
		const toParty = () =>
			send("POST", "/api/renown/chat/party", { text: ":ho_ho_ho:" });
		signIn(ben);
		expect((await toParty()).response.status).toBe(400);
		advance(3000);
		signIn(ada);
		expect((await toParty()).response.status).toBe(201);
	});
});
