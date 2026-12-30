import { sleep } from "bun";
import { describe, expect, test } from "bun:test";
import {
	BIRTHDAY_BARS,
	BIRTHDAY_FIFTH_TITLE,
	BIRTHDAY_KEEPSAKES,
	type BirthdayFriend,
	CAKE_WHOLE_NAMEPLATE,
	cosmeticItem,
} from "@renown/game-data";
import type { Db } from "mongodb";
import { REWARD_GRANTS } from "./birthday-records";
import {
	BIRTHDAY,
	database,
	grantedBars,
	host,
	mercs,
	ON_THE_DAY,
	readPublicBirthday,
	request,
	rewards,
	send,
	setClock,
	setHostBirthday,
	signIn,
	status,
	sync,
	syncToken,
	useBirthdayRoutes,
} from "./birthday-routes-harness";
import { crash, interruptedDb } from "./test-helpers/interrupted-db";

const { openBirthdayCrate } = await import("./birthday-gifts");

useBirthdayRoutes();

/** What the merc's wallet says, as the catalog reads it. */
async function wallet(): Promise<{ bars: number; owned: string[] }> {
	const response = await request("/api/renown/cosmetics/me");
	expect(response.status).toBe(200);
	return (await response.json()) as { bars: number; owned: string[] };
}

/** A change to the merc's cosmetics, from Renown's own site. */
async function write(method: "POST" | "PUT", path: string, body: unknown) {
	return await request(`/api/renown/cosmetics/${path}`, {
		body: JSON.stringify(body),
		headers: {
			"content-type": "application/json",
			origin: "http://localhost:3000",
		},
		method,
	});
}

/** A crate marked open whose gifts were not all written, as before #658. */
function seedOpenedCrate(celebrated = 1) {
	const openedAt = new Date(ON_THE_DAY);
	database.seed("renown_birthdays", [
		{
			_id: host.steamId,
			accountId: host.id,
			birthday: BIRTHDAY,
			boostUntil: new Date(ON_THE_DAY + 24 * 3_600_000),
			celebrated,
			name: host.name,
			openedAt,
			openedYear: 2027,
			setAt: new Date("2027-02-01T12:00:00.000Z"),
			show: false,
		},
	]);
	signIn(host);
}

/** The keys and amounts of the merc's gifts, in order. */
function giftKeys() {
	return rewards(host.steamId)
		.map((grant) => `${grant._id} ${grant.bars}`)
		.sort();
}

/** A merc with a Renown account but no Steam link. */
const EMAIL_ONLY = { id: "bday-email-only", name: "Example Email" };

describe("Birthday on file", () => {
	test("guests, and accounts without Steam, keep no birthday", async () => {
		expect((await request("/api/renown/birthday")).status).toBe(401);
		signIn(EMAIL_ONLY);
		expect((await request("/api/renown/birthday")).status).toBe(409);
	});

	test("a merc with none set sees an empty status", async () => {
		signIn(host);
		expect(await status()).toMatchObject({
			birthday: null,
			cake: [],
			celebrated: 0,
			changeableAt: null,
			openedAt: null,
			show: false,
		});
	});

	test("only real dates are kept, never a year", async () => {
		signIn(host);
		expect((await send("PUT", "", { day: 30, month: 2 })).status).toBe(400);
		expect((await send("PUT", "", { day: 1, month: 13 })).status).toBe(400);
		expect(
			(await send("PUT", "", { day: 1, month: 1, year: 1990 })).status
		).toBe(400);
		const leap = await send("PUT", "", { day: 29, month: 2 });
		expect(leap.status).toBe(200);
		expect(leap.data.birthday).toEqual({ day: 29, month: 2 });
		expect(leap.data.show).toBe(false);
	});

	test("the date changes once a year; showing it changes any time", async () => {
		await setHostBirthday(false);
		const shown = await send("PUT", "", { ...BIRTHDAY, show: true });
		expect(shown.status).toBe(200);
		expect(shown.data.show).toBe(true);
		expect(shown.data.changeableAt).toBe("2028-02-01T12:00:00.000Z");
		expect((await send("PUT", "", { day: 15, month: 3 })).status).toBe(409);
		const hidden = await send("PUT", "", { ...BIRTHDAY, show: false });
		expect(hidden.status).toBe(200);
		expect(hidden.data.show).toBe(false);
		expect(hidden.data.birthday).toEqual(BIRTHDAY);
		expect(hidden.data.changeableAt).toBe("2028-02-01T12:00:00.000Z");

		setClock(Date.parse("2028-02-02T00:00:00.000Z"));
		const moved = await send("PUT", "", { day: 15, month: 3, show: true });
		expect(moved.status).toBe(200);
		expect(moved.data.birthday).toEqual({ day: 15, month: 3 });
	});

	test("a later visit shows the friends without waiting for Steam", async () => {
		const friend = mercs[1] as (typeof mercs)[number];
		signIn(friend);
		await send("PUT", "", { ...BIRTHDAY, show: true });
		signIn(host);
		setClock(ON_THE_DAY);
		const before = (await status()).friends;
		expect(before.map(({ steamId }) => steamId)).toEqual([friend.steamId]);
		// Steam does not answer any more.
		globalThis.fetch = (() =>
			new Promise(() => undefined)) as unknown as typeof fetch;
		setClock(ON_THE_DAY + 600_000);
		expect((await status()).friends).toEqual(before);
	});

	test("after a long break the page waits for the friends list, not for the names", async () => {
		const friend = mercs[1] as (typeof mercs)[number];
		signIn(friend);
		await send("PUT", "", { ...BIRTHDAY, show: true });
		signIn(host);
		setClock(ON_THE_DAY);
		const [named] = (await status()).friends as [BirthdayFriend];
		expect(named.name).not.toBe(friend.name);
		// Seven hours later Steam gives the list, and holds the names back.
		const steam = globalThis.fetch;
		const names = Promise.withResolvers<void>();
		globalThis.fetch = (async (input: string | URL | Request) => {
			if (!String(input).includes("GetFriendList")) {
				await names.promise;
			}
			return await steam(input);
		}) as unknown as typeof fetch;
		setClock(ON_THE_DAY + 7 * 3_600_000);
		expect((await status()).friends).toEqual([
			{ ...named, avatar: null, name: friend.name },
		]);
		// The names come behind the answer; the next visit shows them.
		names.resolve();
		await sleep(20);
		expect((await status()).friends).toEqual([named]);
	});

	test("friends made private are gone after one more visit, and get no cake", async () => {
		const friend = mercs[1] as (typeof mercs)[number];
		signIn(friend);
		await send("PUT", "", { ...BIRTHDAY, show: true });
		signIn(host);
		setClock(ON_THE_DAY);
		expect((await status()).friends).toHaveLength(1);
		globalThis.fetch = (() =>
			Promise.resolve(
				new Response(null, { status: 401 })
			)) as unknown as typeof fetch;
		setClock(ON_THE_DAY + 600_000);
		const cake = await send("POST", "/cake", { steamId: friend.steamId });
		expect(cake.status).toBe(409);
		expect((await status()).friends).toHaveLength(0);
	});

	test("writes come from Renown's own site only", async () => {
		signIn(host);
		const response = await request("/api/renown/birthday", {
			body: JSON.stringify(BIRTHDAY),
			headers: {
				"content-type": "application/json",
				origin: "https://evil.example",
			},
			method: "PUT",
		});
		expect(response.status).toBe(403);
	});

	test("the public answer shows a birthday only when the merc shows it", async () => {
		await setHostBirthday(false);
		setClock(ON_THE_DAY);
		const db = database as unknown as Db;
		expect(await readPublicBirthday(db, host.steamId, new Date())).toEqual({
			birthday: null,
			birthdayToday: false,
		});
		await send("PUT", "", { ...BIRTHDAY, show: true });
		expect(await readPublicBirthday(db, host.steamId, new Date())).toEqual({
			birthday: BIRTHDAY,
			birthdayToday: true,
		});
	});

	test("Admin can switch birthdays off", async () => {
		database.seed("renown_game_config", [
			{ _id: "current", birthdays: { enabled: false, tfParty: "off" } },
		]);
		signIn(host);
		expect((await request("/api/renown/birthday")).status).toBe(404);
		const config = await request(
			"/api/renown/server-config?serverId=teufort-01",
			{
				headers: { authorization: `Bearer ${syncToken}` },
			}
		);
		const body = (await config.json()) as {
			birthdays: { enabled: boolean; tfParty: string; tfPartyOn: boolean };
		};
		expect(body.birthdays).toEqual({
			enabled: false,
			tfParty: "off",
			tfPartyOn: false,
		});
	});
});

describe("The gift crate", () => {
	test("opens once, on the birthday week, with the first keepsake", async () => {
		await setHostBirthday();
		expect((await send("POST", "/open")).status).toBe(409);

		setClock(ON_THE_DAY);
		const opened = await send("POST", "/open");
		expect(opened.status).toBe(200);
		expect(opened.data.celebrated).toBe(1);
		expect(opened.data.openedAt).toBe(new Date(ON_THE_DAY).toISOString());
		expect(opened.data.boostUntil).toBe(
			new Date(ON_THE_DAY + 24 * 3_600_000).toISOString()
		);
		expect((await send("POST", "/open")).status).toBe(409);
		expect(
			rewards(host.steamId)
				.map((grant) => grant.itemId)
				.sort()
		).toEqual(["australium-bars", "hat-party-hat"]);
		expect(grantedBars(host.steamId)).toBe(BIRTHDAY_BARS);

		expect((await wallet()).owned).toContain("hat-party-hat");

		// The game server learns of the boost and the birthday week.
		const news = await sync(host.steamId);
		expect(news.week).toBe(true);
		expect(news.boostUntil).toBe(
			Math.floor((ON_THE_DAY + 24 * 3_600_000) / 1000)
		);
	});

	test("a press that breaks off between two gifts is made good by the next one", async () => {
		await setHostBirthday();
		setClock(ON_THE_DAY);
		const kept = () =>
			rewards(host.steamId)
				.map((grant) => grant.itemId)
				.sort();
		await expect(
			openBirthdayCrate(
				interruptedDb(database, REWARD_GRANTS, 2, crash),
				host.steamId,
				new Date()
			)
		).rejects.toThrow("Example crash");
		expect(kept()).toHaveLength(1);

		const opened = await send("POST", "/open");
		expect(opened.status).toBe(200);
		expect(opened.data.celebrated).toBe(1);
		expect(kept()).toEqual(["australium-bars", "hat-party-hat"]);
		expect(grantedBars(host.steamId)).toBe(BIRTHDAY_BARS);

		expect((await send("POST", "/open")).status).toBe(409);
		expect(kept()).toHaveLength(2);
		expect(grantedBars(host.steamId)).toBe(BIRTHDAY_BARS);
	});

	test("a crate not opened that week is not kept, and the next birthday brings the next keepsake", async () => {
		await setHostBirthday();
		setClock(Date.parse("2027-03-21T00:00:00.000Z"));
		expect((await send("POST", "/open")).status).toBe(409);

		setClock(Date.parse("2028-03-14T00:00:00.000Z"));
		expect((await send("POST", "/open")).status).toBe(200);
		setClock(Date.parse("2029-03-13T06:00:00.000Z"));
		const second = await send("POST", "/open");
		expect(second.status).toBe(200);
		expect(second.data.celebrated).toBe(2);
		expect(rewards(host.steamId).map((grant) => grant.itemId)).toContain(
			"sound-birthday-horn"
		);
		expect(grantedBars(host.steamId)).toBe(2 * BIRTHDAY_BARS);
	});
});

describe("A keepsake given before it was in the catalog", () => {
	const GIFTS = [
		...BIRTHDAY_KEEPSAKES,
		BIRTHDAY_FIFTH_TITLE,
		CAKE_WHOLE_NAMEPLATE,
	];

	test("each one is owned and can be worn", async () => {
		database.seed(
			REWARD_GRANTS,
			GIFTS.map((gift) => ({
				_id: `${host.steamId}:${gift.id}`,
				at: new Date(ON_THE_DAY),
				bars: 0,
				itemId: gift.id,
				kind: gift.kind,
				label: gift.label,
				source: "birthday",
				steamId: host.steamId,
			}))
		);
		signIn(host);
		const { owned } = await wallet();
		for (const { id } of GIFTS) {
			expect(owned).toContain(id);
			const kind = cosmeticItem(id)?.kind;
			const worn = await write("PUT", "equip", { itemId: id, kind });
			expect([id, worn.status]).toEqual([id, 200]);
		}
	});

	test("a merc without the gift cannot buy or wear it", async () => {
		signIn(host);
		expect((await wallet()).owned).not.toContain("hat-party-hat");
		const itemId = "hat-party-hat";
		expect((await write("POST", "buy", { itemId })).status).toBe(403);
		const worn = await write("PUT", "equip", { itemId, kind: "hat" });
		expect(worn.status).not.toBe(200);
	});
});

describe("A crate marked open before its gifts were written", () => {
	const HAT = `${host.steamId}:hat-party-hat 0`;
	const BARS = `${host.steamId}:birthday-metal:2027 ${BIRTHDAY_BARS}`;

	test("the page gives the missing gifts once, also after the week", async () => {
		seedOpenedCrate();
		setClock(Date.parse("2027-05-02T09:00:00.000Z"));
		const first = await status();
		expect(giftKeys()).toEqual([BARS, HAT]);
		expect(first.celebrated).toBe(1);
		await status();
		await status();
		expect(giftKeys()).toEqual([BARS, HAT]);
		expect((await wallet()).bars).toBe(BIRTHDAY_BARS);
	});

	test("the wallet gives them too, and a second read adds nothing", async () => {
		seedOpenedCrate();
		setClock(ON_THE_DAY + 3_600_000);
		for (let read = 0; read < 2; read++) {
			expect((await wallet()).bars).toBe(BIRTHDAY_BARS);
			expect(giftKeys()).toEqual([BARS, HAT]);
		}
	});

	test("only the part that is missing is added", async () => {
		seedOpenedCrate();
		setClock(ON_THE_DAY + 3_600_000);
		const at = new Date(ON_THE_DAY);
		database.seed(REWARD_GRANTS, [
			{
				_id: `${host.steamId}:hat-party-hat`,
				at,
				bars: 0,
				itemId: "hat-party-hat",
				kind: "avatar_hat",
				label: "Party Hat",
				source: "birthday",
				steamId: host.steamId,
			},
		]);
		await status();
		expect(giftKeys()).toEqual([BARS, HAT]);
		const hats = rewards(host.steamId).filter((grant) => grant.bars === 0);
		expect(hats.map((grant) => grant.at)).toEqual([at]);
	});

	test("the number of the crate says which keepsake is owed", async () => {
		seedOpenedCrate(2);
		setClock(ON_THE_DAY + 3_600_000);
		await status();
		expect(giftKeys()).toEqual([BARS, `${host.steamId}:sound-birthday-horn 0`]);
	});

	test("a crate that is whole, or still closed, gives nothing", async () => {
		await setHostBirthday();
		setClock(ON_THE_DAY);
		await status();
		await wallet();
		expect(giftKeys()).toEqual([]);

		expect((await send("POST", "/open")).status).toBe(200);
		await status();
		expect((await wallet()).bars).toBe(BIRTHDAY_BARS);
		expect((await wallet()).bars).toBe(BIRTHDAY_BARS);
		expect(giftKeys()).toEqual([BARS, HAT]);
	});
});
