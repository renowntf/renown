import { describe, expect, test } from "bun:test";
import { BIRTHDAY_BARS } from "@renown/game-data";
import type { Db } from "mongodb";
import { REWARD_GRANTS } from "./birthday-records";
import {
	BIRTHDAY,
	database,
	grantedBars,
	host,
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
