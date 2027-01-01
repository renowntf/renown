import { describe, expect, test } from "bun:test";
import { type DailyDuty, DUTY_PUNCH_XP } from "@renown/game-data";
import {
	card,
	clock,
	database,
	DAY,
	dutyAsOf,
	merc,
	nextDay,
	ORIGIN,
	punch,
	punchDays,
	request,
	setAuthSession,
	setClock,
	START,
	sync,
	syncFor,
	useDailyDutyRoutes,
} from "./daily-duty-routes-harness";

useDailyDutyRoutes();

/** The headers of a merc's last sync on a server: nobody pays its answer. */
const HOLDING = { "X-Renown-Payouts": "none", "X-Renown-Payouts-Hold": "1" };

/** What a game server says about Squad Banners: see squadBannerReport. */
const READY = { "X-Renown-Squad-Banner": "ready" };
const FULL = { "X-Renown-Squad-Banner": "full" };
const raised = (runId: string) => ({ "X-Renown-Squad-Banner-Raised": runId });
const raisedIn = (runId: string) => ({ ...FULL, ...raised(runId) });

describe("In game", () => {
	test("a sync with a cleared wave punches the day; one without does not", async () => {
		expect((await sync("none")).dailyDuty.punched).toBeNull();
		expect((await sync("no-wave")).dailyDuty.punched).toBeNull();
		const answer = await sync("wave");
		expect(answer.dailyDuty.punched).toEqual({ day: 1, reward: null });
		// The XP comes in the same answer, with the other grants.
		expect(answer.birthday.grants).toEqual([
			{ label: "Daily duty, day 1", xp: DUTY_PUNCH_XP },
		]);
		expect((await sync("wave")).dailyDuty.punched).toBeNull();
		setAuthSession({ user: merc });
		expect(await card()).toMatchObject({
			streak: 1,
			today: true,
			todayBy: "game",
		});
	});

	test("the day 7 double XP waits for the next mission, then runs 24 hours", async () => {
		setAuthSession({ user: merc });
		await punchDays(6);
		nextDay();
		// Day 7 punched in game; that sync carried a mission, so it starts.
		const answer = await sync("wave");
		expect(answer.dailyDuty.punched).toEqual({
			day: 7,
			reward: "Double XP for 24 hours, from your next mission",
		});
		const until = answer.dailyDuty.boostUntil;
		expect(until).toBe(Math.floor((clock + DAY) / 1000));
		expect((await card()).boostUntil).toBe(
			new Date(until * 1000).toISOString()
		);
		// A second sync does not add the hours again.
		expect((await sync("none")).dailyDuty.boostUntil).toBe(until);
		nextDay(2);
		expect((await sync("none")).dailyDuty.boostUntil).toBe(0);
	});

	test("a boost earned on the site starts with the first mission after it", async () => {
		setAuthSession({ user: merc });
		await punchDays(7);
		expect((await card()).boostUntil).toBeNull();
		expect((await sync("none")).dailyDuty.boostUntil).toBe(0);
		setClock(clock + 3_600_000);
		expect((await sync("no-wave")).dailyDuty.boostUntil).toBe(
			Math.floor((clock + DAY) / 1000)
		);
	});

	test("a held sync punches the day; its XP and double XP wait for the next one", async () => {
		setAuthSession({ user: merc });
		await punchDays(6);
		await sync("none");
		nextDay();
		const held = await sync("wave", HOLDING);
		expect(held.dailyDuty.punched?.day).toBe(7);
		expect(held.dailyDuty.boostUntil).toBe(0);
		expect(held.birthday.grants).toEqual([]);
		expect(await card()).toMatchObject({ boostUntil: null, today: true });
		setClock(clock + 3_600_000);
		const next = await sync("no-wave");
		expect(next.birthday.grants).toEqual([
			{
				label: expect.stringContaining("Daily duty, day 7"),
				xp: DUTY_PUNCH_XP,
			},
		]);
		expect(next.dailyDuty.boostUntil).toBe(Math.floor((clock + DAY) / 1000));
		expect((await sync("none")).birthday.grants).toEqual([]);
	});
});

async function plant(): Promise<{
	data: DailyDuty & { error?: string };
	status: number;
}> {
	const response = await request("/api/renown/daily-duty/banner", {
		headers: { origin: ORIGIN },
		method: "POST",
	});
	return {
		data: (await response.json()) as DailyDuty & { error?: string },
		status: response.status,
	};
}

describe("Squad Banner", () => {
	test("none to plant until day 14; then one, planted once", async () => {
		setAuthSession({ user: merc });
		await punch();
		expect((await plant()).status).toBe(409);
		nextDay();
		await punchDays(13);
		expect((await card()).banners).toBe(1);
		const planted = await plant();
		expect(planted.status).toBe(200);
		expect(planted.data).toMatchObject({ bannerPlanted: true, banners: 0 });
		const again = await plant();
		expect(again.status).toBe(409);
		expect(again.data.error).toBe(
			"A banner is already planted for your next mission"
		);
	});

	test("it flies in the merc's next mission once, then is spent", async () => {
		setAuthSession({ user: merc });
		await punchDays(14);
		await plant();
		// No mission in this sync: it keeps waiting.
		expect((await sync("none")).dailyDuty).toMatchObject({ banner: false });
		expect((await syncFor(merc.steamId, "run-a")).dailyDuty.banner).toBe(true);
		expect((await syncFor(merc.steamId, "run-a")).dailyDuty.banner).toBe(false);
		expect(await card()).toMatchObject({ bannerPlanted: false, banners: 0 });
	});

	test("a held sync leaves it waiting for the next mission", async () => {
		setAuthSession({ user: merc });
		await punchDays(14);
		await plant();
		const held = await syncFor(merc.steamId, "run-a", "teufort-01", HOLDING);
		expect(held.dailyDuty.banner).toBe(false);
		expect((await card()).bannerPlanted).toBe(true);
		expect((await syncFor(merc.steamId, "run-b")).dailyDuty.banner).toBe(true);
	});

	test("one banner per mission: a squadmate's waits for the next one", async () => {
		const mate = {
			id: "duty-merc-2",
			name: "Example Mate",
			steamId: "76561198000033002",
		};
		database.seed("account", [
			{ accountId: merc.steamId, providerId: "steam", userId: merc.id },
			{ accountId: mate.steamId, providerId: "steam", userId: mate.id },
		]);
		for (const who of [merc, mate]) {
			setClock(START);
			setAuthSession({ user: who });
			await punchDays(14);
			expect((await plant()).status).toBe(200);
		}
		expect((await syncFor(merc.steamId, "run-b")).dailyDuty.banner).toBe(true);
		expect((await syncFor(mate.steamId, "run-b")).dailyDuty.banner).toBe(false);
		setAuthSession({ user: mate });
		expect((await card()).bannerPlanted).toBe(true);
		// The same run id on another server is another mission.
		expect(
			(await syncFor(mate.steamId, "run-b", "expeditions-01")).dailyDuty.banner
		).toBe(true);
	});

	test("a lost answer is given again until the server says the banner is up", async () => {
		setAuthSession({ user: merc });
		await punchDays(44);
		await plant();
		const sent = (runId: string, headers: Record<string, string>) =>
			syncFor(merc.steamId, runId, "teufort-01", headers);
		expect((await sent("run-a", READY)).dailyDuty.banner).toBe(true);
		// That answer never arrived.
		expect((await sent("run-a", READY)).dailyDuty.banner).toBe(true);
		expect((await card()).bannerPlanted).toBe(true);

		expect((await sent("run-a", raisedIn("run-a"))).dailyDuty.banner).toBe(
			false
		);
		expect(await card()).toMatchObject({ bannerPlanted: false, banners: 1 });

		// The server goes on saying so; the next banner is not spent by it.
		expect((await plant()).status).toBe(200);
		await sent("run-a", raisedIn("run-a"));
		await sent("run-a", { ...HOLDING, ...raisedIn("run-a") });
		expect((await card()).bannerPlanted).toBe(true);
		// Not twice in one mission, also when the plugin was loaded again.
		expect((await sent("run-a", READY)).dailyDuty.banner).toBe(false);
		const next = await sent("run-b", { ...READY, ...raised("run-a") });
		expect(next.dailyDuty.banner).toBe(true);
	});

	test("a merc's last sync on a server still says that their banner flew", async () => {
		setAuthSession({ user: merc });
		await punchDays(14);
		await plant();
		await syncFor(merc.steamId, "run-a", "teufort-01", READY);
		const last = { ...HOLDING, ...raisedIn("run-a") };
		await syncFor(merc.steamId, "run-a", "teufort-01", last);
		expect((await card()).bannerPlanted).toBe(false);
	});

	test("a banner the server has no place for stays planted", async () => {
		setAuthSession({ user: merc });
		await punchDays(14);
		await plant();
		// A squadmate's banner flies there: this one did not go up.
		const full = await syncFor(merc.steamId, "run-a", "teufort-01", FULL);
		expect(full.dailyDuty.banner).toBe(false);
		// A run ID that cannot be one spends nothing.
		await syncFor(merc.steamId, "run-a", "teufort-01", raisedIn("Run A!"));
		expect((await card()).bannerPlanted).toBe(true);
		const next = await syncFor(merc.steamId, "run-b", "teufort-01", READY);
		expect(next.dailyDuty.banner).toBe(true);
	});

	test("banners are capped at three held", async () => {
		setAuthSession({ user: merc });
		await punchDays(30 * 4);
		expect((await card()).banners).toBe(3);
	});
});

describe("Missed days, by the rules", () => {
	test("slips cover missed days one each; too many end the streak and keep the slips", () => {
		expect(dutyAsOf({ lastDay: 10, slips: 2, streak: 5 }, 11)).toEqual({
			slips: 2,
			slipsSpent: 0,
			streak: 5,
		});
		expect(dutyAsOf({ lastDay: 10, slips: 2, streak: 5 }, 13)).toEqual({
			slips: 0,
			slipsSpent: 2,
			streak: 5,
		});
		expect(dutyAsOf({ lastDay: 10, slips: 2, streak: 5 }, 14)).toEqual({
			slips: 2,
			slipsSpent: 0,
			streak: 0,
		});
		expect(dutyAsOf({ lastDay: -1, slips: 0, streak: 0 }, 14).streak).toBe(0);
	});
});
