import { describe, expect, test } from "bun:test";
import { DEFAULT_ADMIN_CONFIG, DUTY_MAX_REROLLS } from "@renown/game-data";
import type { Db } from "mongodb";
import {
	claim,
	clock,
	database,
	merc,
	mountSeasonPassRoutes,
	pass,
	rewardAt,
	setSession,
	sync,
} from "./season-pass-routes-harness";
import { crash, interruptedDb } from "./test-helpers/interrupted-db";
import { MONTHLY_FROM_AUGUST } from "./test-helpers/seasons";

// A Contract Reroll from the pass when the daily duty pocket is full: it is
// refused and stays on the track. Example data only.

mountSeasonPassRoutes();

// Loaded after the harness has mocked the database and the env.
const { claimSeasonPassReward, SEASON_PASS_CLAIMS } = await import(
	"./season-pass-store"
);

const FULL = `Your pocket for Contract Rerolls is full: it holds ${DUTY_MAX_REROLLS} at most. Use one on a contract, then claim this one.`;

/** Puts exactly `rerolls` Contract Rerolls in the merc's pocket. */
function fillPocket(rerolls: number) {
	database.clear("renown_daily_duty");
	database.seed("renown_daily_duty", [
		{ _id: merc.steamId, lastDay: null, rerolls, streak: 0, total: 0 },
	]);
}

function pocket() {
	return database
		.documents("renown_daily_duty")
		.find((doc) => doc._id === merc.steamId)?.rerolls;
}

function passGrants() {
	return database
		.documents("renown_reward_grants")
		.filter((grant) => grant.source === "season-pass");
}

/** The claim as the route makes it, on a database that is interrupted. */
function claimOn(db: Db, rewardId: string) {
	return claimSeasonPassReward(
		db,
		merc.steamId,
		{ ...DEFAULT_ADMIN_CONFIG, season: MONTHLY_FROM_AUGUST },
		rewardId,
		new Date(clock)
	);
}

describe("A Contract Reroll and a full pocket", () => {
	test("it is refused and stays on the track until there is room", async () => {
		await sync(12_430, 3);
		setSession({ user: merc });
		const reroll = rewardAt(clock, 15, "contractReroll");
		fillPocket(DUTY_MAX_REROLLS);
		const refused = await claim(reroll.id);
		expect(refused.status).toBe(409);
		expect(refused.data.error).toBe(FULL);
		expect(database.documents(SEASON_PASS_CLAIMS)).toHaveLength(0);
		expect(passGrants()).toHaveLength(0);
		expect(pocket()).toBe(DUTY_MAX_REROLLS);
		expect((await pass()).claimed).not.toContain(reroll.id);

		fillPocket(DUTY_MAX_REROLLS - 1);
		const claimed = await claim(reroll.id);
		expect(claimed.status).toBe(200);
		expect(claimed.data.claimed).toContain(reroll.id);
		expect(pocket()).toBe(DUTY_MAX_REROLLS);
		// Claimed before: a full pocket does not matter any more.
		expect((await claim(reroll.id)).status).toBe(200);
		expect(pocket()).toBe(DUTY_MAX_REROLLS);
		expect(passGrants()).toHaveLength(1);
	});

	test("a level that is not reached is said first", async () => {
		await sync(0, 3);
		setSession({ user: merc });
		fillPocket(DUTY_MAX_REROLLS);
		const refused = await claim(rewardAt(clock, 15, "contractReroll").id);
		expect(refused.data.error).toBe("Reach level 15 first");
	});

	test("a pocket that fills up during the claim keeps it on the track", async () => {
		await sync(12_430, 3);
		setSession({ user: merc });
		const reroll = rewardAt(clock, 15, "contractReroll");
		// After the look at the pocket: the first write keeps the claim.
		const overtaken = interruptedDb(database, SEASON_PASS_CLAIMS, 1, () =>
			fillPocket(DUTY_MAX_REROLLS)
		);
		expect(await claimOn(overtaken, reroll.id)).toEqual({
			error: FULL,
			status: 409,
		});
		expect((await pass()).claimed).not.toContain(reroll.id);
		expect(passGrants()).toHaveLength(0);

		fillPocket(0);
		expect((await claim(reroll.id)).data.claimed).toContain(reroll.id);
		expect(pocket()).toBe(1);
	});

	// Every write a claim makes, each lost once: the reroll is never lost
	// with it, and never paid twice.
	for (const [name, nth] of [
		[SEASON_PASS_CLAIMS, 1],
		["renown_daily_duty", 1],
		["renown_daily_duty", 2],
		["renown_reward_grants", 1],
		[SEASON_PASS_CLAIMS, 2],
	] as const) {
		for (const start of [0, DUTY_MAX_REROLLS - 1]) {
			test(`with ${start} held, a claim cut off at write ${nth} to ${name} pays on the next try, once`, async () => {
				await sync(12_430, 3);
				setSession({ user: merc });
				fillPocket(start);
				const reroll = rewardAt(clock, 15, "contractReroll");
				let cut = false;
				const lost = interruptedDb(database, name, nth, () => {
					cut = true;
					crash();
				});
				await expect(claimOn(lost, reroll.id)).rejects.toThrow();
				expect(cut).toBe(true);
				expect((await pass()).claimed).not.toContain(reroll.id);

				for (let tries = 0; tries < 2; tries++) {
					const again = await claim(reroll.id);
					expect(again.status).toBe(200);
					expect(again.data.claimed).toContain(reroll.id);
					expect(pocket()).toBe(start + 1);
				}
				expect(passGrants()).toHaveLength(1);
			});
		}
	}

	test("two claims at once pay one reroll", async () => {
		await sync(12_430, 3);
		setSession({ user: merc });
		const reroll = rewardAt(clock, 15, "contractReroll");
		const both = await Promise.all([claim(reroll.id), claim(reroll.id)]);
		expect(both.map((answer) => answer.status)).toEqual([200, 200]);
		expect(pocket()).toBe(1);
		expect(passGrants()).toHaveLength(1);
	});
});
