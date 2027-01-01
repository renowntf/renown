import { describe, expect, setSystemTime, test } from "bun:test";
import { PARTY_MAX_MEMBERS } from "@renown/game-data";

import {
	AVATAR,
	database,
	forgetSteamFriends,
	leader,
	MEMBER_AWAY_MS,
	MEMBER_GONE_MS,
	mercs,
	missions,
	NOT_A_FRIEND,
	partyUp,
	post,
	request,
	second,
	setSession,
	setSteamFriends,
	signIn,
	status,
	STRANGER_TO_RENOWN,
	third,
	usePartyRoutes,
} from "./party-routes-harness";

usePartyRoutes();

describe("Parties", () => {
	test("a party needs a signed-in Steam account and a request from Renown", async () => {
		expect((await request("/api/renown/party")).status).toBe(401);
		expect((await post("/create")).response.status).toBe(401);
		expect((await request("/api/renown/friends")).status).toBe(401);

		setSession({ user: { id: "email-only", name: "Example Email Merc" } });
		const noSteam = await request("/api/renown/party");
		expect(noSteam.status).toBe(409);
		expect(noSteam.headers.get("cache-control")).toContain("no-store");

		signIn(leader);
		const foreign = await request("/api/renown/party", {
			headers: { origin: "https://evil.example" },
		});
		expect(foreign.status).toBe(403);
		// A form another site submits is not JSON and is turned away.
		const form = await request("/api/renown/party/leave", {
			body: "x=1",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			method: "POST",
		});
		expect(form.status).toBe(415);
		expect(database.documents("renown_parties")).toHaveLength(0);
	});

	test("a player alone has no party until they make one", async () => {
		signIn(leader);
		const alone = await status();
		expect(alone.party).toBeNull();
		expect(alone.queue).toBeNull();
		expect(alone.open).toBe(true);
		expect(alone.me).toEqual({
			cleared: [],
			clearedBefore: [],
			displayName: "Example Merc 1",
			image: AVATAR,
			// No class picked or played yet: the lineup names no class.
			playerClass: null,
			steamId: leader.steamId,
		});

		const made = await post("/create");
		expect(made.data.party?.code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
		expect(made.data.party?.members).toEqual([
			{
				// Their game client joined no server of a match yet.
				arrivedAt: null,
				away: false,
				cleared: [],
				displayName: "Example Merc 1",
				image: AVATAR,
				leader: true,
				// Their own ping limit (matchmaking-settings.ts): off.
				pingLimit: null,
				pings: null,
				playerClass: null,
				// In the queue now, and ready for it: a leader always is.
				queued: false,
				ready: true,
				steamId: leader.steamId,
				// Missions suggested to the leader (party-lead.ts): none yet.
				wants: [],
				you: true,
			},
		]);
		expect(made.data.party?.handover).toBeNull();
		// Asking again keeps the same party and code.
		expect((await post("/create")).data.party?.id).toBe(made.data.party?.id);
		expect(database.documents("renown_parties")).toHaveLength(1);
	});

	test("only one of Steam's pictures is shown to other players", async () => {
		setSession({
			user: {
				id: leader.id,
				image: "https://tracker.example/pixel.gif",
				name: "  ",
			},
		});
		const made = await post("/create");
		const [member] = made.data.party?.members ?? [];
		expect(member?.image).toBeNull();
		// A blank name falls back to a placeholder.
		expect(member?.displayName).toBe("Unlinked merc");
	});

	test("a Steam friend with a Renown account can be invited and accepts", async () => {
		signIn(leader);
		const sent = await post("/invite", { steamId: second.steamId });
		expect(sent.response.status).toBe(200);
		expect(sent.data.party?.pending).toEqual([
			{
				displayName: "Steam Name 02",
				image: AVATAR,
				sentAt: expect.any(String),
				steamId: second.steamId,
				yours: true,
			},
		]);
		// Inviting twice changes nothing.
		expect(
			(await post("/invite", { steamId: second.steamId })).data.party?.pending
		).toHaveLength(1);

		signIn(second);
		const invited = await status();
		expect(invited.party).toBeNull();
		expect(invited.invites).toEqual([
			{
				from: {
					displayName: "Example Merc 1",
					image: AVATAR,
					steamId: leader.steamId,
				},
				members: 1,
				partyId: sent.data.party?.id ?? "",
				sentAt: expect.any(String),
			},
		]);

		const joined = await post("/join", { partyId: sent.data.party?.id });
		expect(joined.response.status).toBe(200);
		expect(joined.data.invites).toEqual([]);
		expect(joined.data.party?.pending).toEqual([]);
		expect(
			joined.data.party?.members.map((member) => [
				member.steamId,
				member.leader,
				member.you,
			])
		).toEqual([
			[leader.steamId, true, false],
			[second.steamId, false, true],
		]);
	});

	test("an invite can be declined, taken back, and runs out", async () => {
		signIn(leader);
		const sent = await post("/invite", { steamId: second.steamId });
		const partyId = sent.data.party?.id;
		signIn(second);
		expect((await post("/decline", { partyId })).data.invites).toEqual([]);
		expect((await post("/join", { partyId })).response.status).toBe(404);

		signIn(leader);
		await post("/invite", { steamId: second.steamId });
		expect(
			(await post("/kick", { steamId: second.steamId })).data.party?.pending
		).toEqual([]);

		await post("/invite", { steamId: second.steamId });
		setSystemTime(new Date(Date.now() + 601_000));
		signIn(second);
		expect((await status()).invites).toEqual([]);
		expect((await post("/join", { partyId })).response.status).toBe(404);
	});

	test("who sent an invite can take it back, another member cannot (#936)", async () => {
		await partyUp(second, third);
		const friend = mercs[3] as (typeof mercs)[number];
		setSteamFriends([friend.steamId]);
		forgetSteamFriends();
		signIn(second);
		const sent = await post("/invite", { steamId: friend.steamId });
		expect(sent.data.party?.pending.map((one) => one.yours)).toEqual([true]);

		signIn(third);
		const seen = (await status()).party?.pending ?? [];
		expect(seen.map((one) => one.yours)).toEqual([false]);
		expect(seen[0]).not.toHaveProperty("invitedBy");
		expect(
			(await post("/kick", { steamId: friend.steamId })).response.status
		).toBe(403);

		signIn(second);
		const taken = await post("/kick", { steamId: friend.steamId });
		expect(taken.response.status).toBe(200);
		expect(taken.data.party?.pending).toEqual([]);
	});

	test("taking back an invite never removes a friend who just accepted it", async () => {
		await partyUp(second);
		signIn(leader);
		const late = { invite: true, steamId: second.steamId };
		const kept = await post("/kick", late);
		expect(kept.response.status).toBe(200);
		expect(kept.data.party?.members.map((one) => one.steamId)).toEqual([
			leader.steamId,
			second.steamId,
		]);

		// An invite nobody answered yet is taken back.
		await post("/invite", { steamId: third.steamId });
		const taken = await post("/kick", {
			invite: true,
			steamId: third.steamId,
		});
		expect(taken.data.party?.pending).toEqual([]);
	});

	test("strangers cannot be invited, and nobody without an account", async () => {
		signIn(leader);
		const stranger = await post("/invite", { steamId: NOT_A_FRIEND.steamId });
		expect(stranger.response.status).toBe(403);
		const noAccount = await post("/invite", { steamId: STRANGER_TO_RENOWN });
		expect(noAccount.response.status).toBe(404);
		expect(noAccount.error).toContain("party link");
		expect(
			(await post("/invite", { steamId: leader.steamId })).response.status
		).toBe(400);
		expect((await post("/invite", { steamId: "nope" })).response.status).toBe(
			400
		);

		setSteamFriends("private");
		forgetSteamFriends();
		const hidden = await post("/invite", { steamId: second.steamId });
		expect(hidden.response.status).toBe(409);
		expect(hidden.error).toContain("not public");
		expect((await status()).party?.pending).toEqual([]);
	});

	test("the invite code lets a player in until the party is full", async () => {
		// Nothing picked: the party holds the most any mission on now takes,
		// an Expedition's 32 (#62).
		setSystemTime(new Date("2026-11-28T12:00:00.000Z"));
		const code = await partyUp(second);
		expect((await status()).party?.members).toHaveLength(2);

		// Typed by hand: lower case and spaced.
		signIn(third);
		const typed = `${code.slice(0, 4)} ${code.slice(4)}`.toLowerCase();
		expect(
			(await post("/join", { code: typed })).data.party?.members
		).toHaveLength(3);
		expect((await post("/join", { code: "AAAAAAAA" })).response.status).toBe(
			404
		);
		expect((await post("/join", { code: "not a code" })).response.status).toBe(
			400
		);

		for (const merc of mercs.slice(3, PARTY_MAX_MEMBERS)) {
			signIn(merc);
			expect((await post("/join", { code })).response.status).toBe(200);
		}
		signIn(mercs[PARTY_MAX_MEMBERS] as (typeof mercs)[number]);
		const full = await post("/join", { code });
		expect(full.response.status).toBe(409);
		expect(full.error).toBe(
			`That party is full: no mission on now takes more than ${PARTY_MAX_MEMBERS} mercs.`
		);
	});

	test("joining another party leaves the first one", async () => {
		await partyUp(second);
		signIn(third);
		const other = await post("/create");
		signIn(second);
		const moved = await post("/join", { code: other.data.party?.code });
		expect(moved.data.party?.id).toBe(other.data.party?.id);
		signIn(leader);
		expect((await status()).party?.members).toHaveLength(1);
	});

	test("only the leader removes members, hands over and picks missions", async () => {
		await partyUp(second, third);
		const entries = await missions();
		const pick = {
			entryIds: [entries[0]?.id ?? ""],
			pick: "uncompleted" as const,
		};

		signIn(second);
		expect(
			(await post("/kick", { steamId: third.steamId })).response.status
		).toBe(403);
		expect(
			(await post("/promote", { steamId: second.steamId })).response.status
		).toBe(403);
		expect((await post("/selection", pick)).response.status).toBe(403);
		expect((await post("/queue")).response.status).toBe(403);

		signIn(leader);
		expect((await post("/selection", pick)).data.party?.selection).toEqual(
			pick
		);
		expect(
			(await post("/selection", { entryIds: ["../etc"], pick: "chosen" }))
				.response.status
		).toBe(400);
		const kicked = await post("/kick", { steamId: third.steamId });
		expect(kicked.data.party?.members.map((member) => member.steamId)).toEqual([
			leader.steamId,
			second.steamId,
		]);
		signIn(third);
		expect((await status()).party).toBeNull();

		signIn(leader);
		const handed = await post("/promote", { steamId: second.steamId });
		expect(
			handed.data.party?.members.find((member) => member.leader)?.steamId
		).toBe(second.steamId);
		expect((await post("/selection", pick)).response.status).toBe(403);
	});

	test("the next member leads when the leader leaves, and an empty party goes", async () => {
		await partyUp(second, third);
		expect((await post("/leave")).data.party).toBeNull();
		signIn(second);
		const rest = await status();
		expect(
			rest.party?.members.map((member) => [member.steamId, member.leader])
		).toEqual([
			[second.steamId, true],
			[third.steamId, false],
		]);
		await post("/leave");
		signIn(third);
		await post("/leave");
		expect(database.documents("renown_parties")).toHaveLength(0);
	});

	test("a member who is gone shows as away and then drops out", async () => {
		await partyUp(second);
		setSystemTime(new Date(Date.now() + MEMBER_AWAY_MS + 1000));
		const away = await status();
		expect(away.party?.members.map((member) => member.away)).toEqual([
			false,
			true,
		]);
		setSystemTime(new Date(Date.now() + MEMBER_GONE_MS));
		expect((await status()).party?.members).toHaveLength(1);
		// The dropped member's browser comes back to no party.
		signIn(second);
		expect((await status()).party).toBeNull();
	});
});
