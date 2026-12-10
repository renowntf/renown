import { describe, expect, test } from "bun:test";
import { CAKE_GIVER_XP, CAKE_SLICE_XP, CAKE_WHOLE_XP } from "@renown/game-data";
import {
	BIRTHDAY,
	grantedBars,
	host,
	mercs,
	ON_THE_DAY,
	request,
	rewards,
	send,
	setClock,
	setHostBirthday,
	signIn,
	status,
	STRANGER,
	sync,
	syncToken,
	useBirthdayRoutes,
} from "./birthday-routes-harness";

useBirthdayRoutes();

const guests = mercs.slice(1);
const friend = guests[0] as (typeof mercs)[number];
const TF_PARTY = Date.parse("2027-08-24T12:00:00.000Z");

describe("Cake from friends", () => {
	test("a friend sends one slice, and both are paid once by a game server", async () => {
		await setHostBirthday();
		setClock(ON_THE_DAY);
		signIn(friend);
		const before = await status();
		expect(before.friends).toEqual([
			{
				avatar: null,
				birthday: BIRTHDAY,
				name: `Steam Name ${host.steamId.slice(-2)}`,
				sliceSent: false,
				steamId: host.steamId,
			},
		]);
		const sent = await send("POST", "/cake", { steamId: host.steamId });
		expect(sent.status).toBe(200);
		expect(sent.data.friends[0]?.sliceSent).toBe(true);
		expect(
			(await send("POST", "/cake", { steamId: host.steamId })).status
		).toBe(409);

		signIn(host);
		expect((await status()).cake).toMatchObject([
			{ fromName: friend.name, fromSteamId: friend.steamId },
		]);

		expect((await sync(host.steamId)).grants).toEqual([
			{ label: `Cake from ${friend.name}`, xp: CAKE_SLICE_XP },
		]);
		expect(
			(await sync(host.steamId, { serverId: "expeditions-01" })).grants
		).toEqual([]);
		expect((await sync(friend.steamId)).grants).toEqual([
			{ label: `Cake for ${host.name}`, xp: CAKE_GIVER_XP },
		]);
	});

	test("no cake outside the week, to strangers or to yourself", async () => {
		await setHostBirthday();
		signIn(friend);
		expect(
			(await send("POST", "/cake", { steamId: host.steamId })).status
		).toBe(409);
		setClock(ON_THE_DAY);
		signIn(STRANGER);
		expect(
			(await send("POST", "/cake", { steamId: host.steamId })).status
		).toBe(409);
		signIn(host);
		expect(
			(await send("POST", "/cake", { steamId: host.steamId })).status
		).toBe(409);
		expect((await send("POST", "/cake", { steamId: "nope" })).status).toBe(400);
	});

	test("eight slices make a whole cake; a ninth is refused", async () => {
		await setHostBirthday();
		setClock(ON_THE_DAY);
		for (const guest of guests.slice(0, 8)) {
			signIn(guest);
			setClock(Date.now() + 60_000);
			expect(
				(await send("POST", "/cake", { steamId: host.steamId })).status
			).toBe(200);
		}
		signIn(guests[8] as (typeof mercs)[number]);
		expect(
			(await send("POST", "/cake", { steamId: host.steamId })).status
		).toBe(409);

		signIn(host);
		expect((await status()).cake).toHaveLength(8);
		const paid = [
			...(await sync(host.steamId)).grants,
			...(await sync(host.steamId)).grants,
		];
		expect(paid.reduce((sum, grant) => sum + grant.xp, 0)).toBe(
			8 * CAKE_SLICE_XP + CAKE_WHOLE_XP
		);
		expect(rewards(host.steamId).map((grant) => grant.itemId)).toContain(
			"nameplate-cake-day"
		);
	});
});

describe("Team Fortress's birthday", () => {
	test("a mission at the party pays a Party Hat and bars once a year", async () => {
		setClock(TF_PARTY);
		expect((await sync(host.steamId)).partyGifts).toEqual([]);
		expect((await sync(host.steamId, { played: true })).partyGifts).toEqual([
			"Party Hat",
			"9 Australium bars",
		]);
		expect((await sync(host.steamId, { played: true })).partyGifts).toEqual([]);
		expect(grantedBars(host.steamId)).toBe(9);

		// Next year the hat is owned, so it is bars in its place.
		setClock(TF_PARTY + 365 * 86_400_000);
		expect((await sync(host.steamId, { played: true })).partyGifts).toEqual([
			"18 Australium bars",
		]);
		expect(grantedBars(host.steamId)).toBe(27);
	});

	test("the server config says whether the party is on", async () => {
		const ask = async () => {
			const response = await request(
				"/api/renown/server-config?serverId=teufort-01",
				{ headers: { authorization: `Bearer ${syncToken}` } }
			);
			return ((await response.json()) as { birthdays: unknown }).birthdays;
		};
		expect(await ask()).toEqual({
			enabled: true,
			tfParty: "auto",
			tfPartyOn: false,
		});
		setClock(TF_PARTY);
		expect(await ask()).toEqual({
			enabled: true,
			tfParty: "auto",
			tfPartyOn: true,
		});
	});
});
