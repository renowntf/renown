import { describe, expect, test } from "bun:test";
import {
	DUTY_MAX_REROLLS,
	DUTY_MAX_SLIPS,
	DUTY_PUNCH_XP,
	dutyDay,
	dutyDayBarsWith,
} from "@renown/game-data";
import {
	card,
	clock,
	database,
	merc,
	nextDay,
	punch,
	punchDays,
	request,
	setAuthSession,
	setClock,
	START,
	sync,
	useDailyDutyRoutes,
} from "./daily-duty-routes-harness";
import { crash, interruptedDb } from "./test-helpers/interrupted-db";

useDailyDutyRoutes();

// Loaded after the harness has mocked the database and the env.
const { punchDailyDuty } = await import("./daily-duty-punch");

const EMAIL_ONLY = { id: "duty-email-only", name: "Example Email" };

function grants(source: string) {
	return database
		.documents("renown_xp_grants")
		.filter(
			(grant) => grant.steamId === merc.steamId && grant.source === source
		);
}

function rewards() {
	return database
		.documents("renown_reward_grants")
		.filter((grant) => grant.steamId === merc.steamId);
}

/** Bar grants by key: "duty-scrap" for the day's bars, "duty-star" for a
 *  star day's. */
function barGrants(key: "duty-scrap" | "duty-star") {
	return rewards().filter(
		(grant) =>
			grant.kind === "bars" &&
			grant.itemId === "australium-bars" &&
			String(grant._id).includes(`:${key}:`)
	);
}

describe("The card", () => {
	test("guests get nothing, accounts without Steam are told to link it", async () => {
		expect((await request("/api/renown/daily-duty")).status).toBe(401);
		setAuthSession({ user: EMAIL_ONLY });
		expect((await request("/api/renown/daily-duty")).status).toBe(409);
	});

	test("a new merc sees an empty card", async () => {
		setAuthSession({ user: merc });
		expect(await card()).toEqual({
			bannerPlanted: false,
			banners: 0,
			best: 0,
			boostUntil: null,
			rerolls: 0,
			slips: 0,
			streak: 0,
			today: false,
			todayBy: null,
			total: 0,
		});
	});

	test("a punch from another site is refused", async () => {
		setAuthSession({ user: merc });
		const response = await request("/api/renown/daily-duty", {
			headers: { origin: "https://example.invalid" },
			method: "POST",
		});
		expect(response.status).toBe(403);
		expect((await card()).total).toBe(0);
	});
});

describe("Punching in", () => {
	test("one punch a day: the second the same day changes nothing", async () => {
		setAuthSession({ user: merc });
		const first = await punch();
		expect(first).toMatchObject({
			streak: 1,
			today: true,
			todayBy: "site",
			total: 1,
		});
		setClock(START + 6 * 3_600_000);
		expect(await punch()).toEqual(first);
		expect(grants("daily-duty")).toHaveLength(1);
		expect(grants("daily-duty")[0]).toMatchObject({
			paidAt: null,
			xp: DUTY_PUNCH_XP,
		});
	});

	test("the day turns at midnight UTC", async () => {
		setAuthSession({ user: merc });
		setClock(Date.parse("2027-04-01T23:59:00.000Z"));
		await punch();
		setClock(Date.parse("2027-04-02T00:01:00.000Z"));
		expect(await card()).toMatchObject({ streak: 1, today: false });
		expect(await punch()).toMatchObject({ streak: 2, today: true, total: 2 });
	});

	test("a missed day with no Late Slip starts the streak over, best is kept", async () => {
		setAuthSession({ user: merc });
		await punchDays(4);
		nextDay(2);
		expect(await card()).toMatchObject({ best: 4, streak: 0, today: false });
		expect(await punch()).toMatchObject({ best: 4, streak: 1, total: 5 });
	});

	test("every day pays XP and one Australium bar, each once", async () => {
		setAuthSession({ user: merc });
		await punchDays(2);
		expect(grants("daily-duty").map((grant) => grant.xp)).toEqual([
			DUTY_PUNCH_XP,
			DUTY_PUNCH_XP,
		]);
		const daily = barGrants("duty-scrap");
		expect(daily).toHaveLength(2);
		expect(daily.every((grant) => grant.bars === 1)).toBe(true);
	});
});

/** Punches today's card, and the first write to `store` fails. */
async function punchUnpaid(store: "renown_reward_grants" | "renown_xp_grants") {
	await expect(
		punchDailyDuty(
			interruptedDb(database, store, 1, crash),
			merc.steamId,
			"site",
			new Date(clock)
		)
	).rejects.toThrow("Example crash");
}

describe("A punch whose pay failed", () => {
	test("the next press pays it, once", async () => {
		setAuthSession({ user: merc });
		await punchUnpaid("renown_xp_grants");
		expect(grants("daily-duty")).toHaveLength(0);
		const paid = await punch();
		expect(paid).toMatchObject({ streak: 1, today: true, total: 1 });
		expect(await punch()).toEqual(paid);
		expect(grants("daily-duty")).toHaveLength(1);
		expect(barGrants("duty-scrap")).toHaveLength(1);
	});

	test("the next read of the card pays only what is missing", async () => {
		setAuthSession({ user: merc });
		await punchUnpaid("renown_reward_grants");
		expect(grants("daily-duty")).toHaveLength(1);
		expect(barGrants("duty-scrap")).toHaveLength(0);
		await card();
		await card();
		expect(grants("daily-duty")).toHaveLength(1);
		expect(barGrants("duty-scrap")).toHaveLength(1);
	});

	test("a cleared wave pays it, and the game says the punch once", async () => {
		await punchUnpaid("renown_xp_grants");
		expect((await sync("wave")).dailyDuty.punched).toEqual({
			day: 1,
			reward: null,
		});
		expect((await sync("wave")).dailyDuty.punched).toBeNull();
		expect(grants("daily-duty")).toHaveLength(1);
	});

	test("the next day's punch pays the star day before it too", async () => {
		setAuthSession({ user: merc });
		await punchDays(2);
		nextDay();
		await punchUnpaid("renown_xp_grants");
		nextDay();
		expect(await punch()).toMatchObject({ streak: 4, total: 4 });
		expect(grants("daily-duty")).toHaveLength(4);
		expect(barGrants("duty-scrap")).toHaveLength(4);
		expect(barGrants("duty-star")).toHaveLength(1);
	});

	test("a card from before the mark is not paid again", async () => {
		setAuthSession({ user: merc });
		database.seed("renown_daily_duty", [
			{
				_id: merc.steamId,
				banners: 0,
				best: 3,
				boostUntil: null,
				lastBy: "site",
				lastDay: dutyDay(new Date(clock)),
				pendingBoostHours: 0,
				rerolls: 0,
				slips: 0,
				streak: 3,
				total: 3,
				updatedAt: new Date(clock),
			},
		]);
		await card();
		await punch();
		expect(grants("daily-duty")).toHaveLength(0);
		expect(rewards()).toHaveLength(0);
	});
});

describe("Star days", () => {
	test("day 3 3 bars, day 5 a Reroll, day 10 a Late Slip, day 14 +1,000 XP", async () => {
		setAuthSession({ user: merc });
		const day14 = await punchDays(14);
		expect(day14).toMatchObject({ rerolls: 1, slips: 1, streak: 14 });
		const stars = barGrants("duty-star");
		expect(stars).toHaveLength(1);
		expect(stars[0]).toMatchObject({ bars: 3, label: "3 Australium bars" });
		// Day 14 in two grants: the plugin pays at most 1,000 XP for one.
		const xp = grants("daily-duty").map((grant) => grant.xp);
		expect(xp).toHaveLength(15);
		expect(xp.slice(13)).toEqual([1000, DUTY_PUNCH_XP]);
		expect(xp.filter((value) => value !== DUTY_PUNCH_XP)).toHaveLength(1);
		const banners = database
			.documents("renown_daily_duty")
			.find((duty) => duty._id === merc.steamId)?.banners;
		expect(banners).toBe(1);
	});

	test("a Late Slip keeps the streak through a missed day", async () => {
		setAuthSession({ user: merc });
		await punchDays(10);
		nextDay(2);
		expect(await card()).toMatchObject({ slips: 0, streak: 10, today: false });
		expect(await punch()).toMatchObject({ slips: 0, streak: 11 });
	});

	test("day 21 pays 18 bars, day 30 the title and nameplate once", async () => {
		setAuthSession({ user: merc });
		await punchDays(30);
		const big = barGrants("duty-star").filter((grant) => grant.bars === 18);
		expect(big).toHaveLength(1);
		expect(big[0]?.label).toBe("18 Australium bars");
		const items = rewards()
			.filter((grant) => grant.kind === "title" || grant.kind === "nameplate")
			.map((grant) => grant.itemId)
			.sort();
		expect(items).toEqual(["nameplate-time-card", "title-never-late"]);
		// The second card pays its stars again, but the title only once.
		nextDay();
		await punchDays(30);
		expect(
			rewards().filter(
				(grant) => grant.kind === "title" || grant.kind === "nameplate"
			)
		).toHaveLength(2);
		expect(
			barGrants("duty-star").filter((grant) => grant.bars === 18)
		).toHaveLength(2);
	});

	test("Rerolls and Late Slips are capped", async () => {
		setAuthSession({ user: merc });
		await punchDays(30 * 4);
		const duty = await card();
		expect(duty.rerolls).toBe(DUTY_MAX_REROLLS);
		expect(duty.slips).toBe(DUTY_MAX_SLIPS);
		expect(duty.streak).toBe(120);
	});

	test("each day of the card credits the bars the site shows for that day", async () => {
		setAuthSession({ user: merc });
		await punchDays(30);
		const byDay = new Map<number, number>();
		for (const grant of [
			...barGrants("duty-scrap"),
			...barGrants("duty-star"),
		]) {
			const day = Number(String(grant._id).split(":").pop());
			byDay.set(day, (byDay.get(day) ?? 0) + Number(grant.bars));
		}
		const credited = [...byDay.entries()]
			.sort((a, b) => a[0] - b[0])
			.map(([, bars]) => bars);
		expect(credited).toEqual(
			Array.from({ length: 30 }, (_, day) => dutyDayBarsWith(day + 1).total)
		);
		expect(credited[2]).toBe(4);
		expect(credited[20]).toBe(19);
	});
});
