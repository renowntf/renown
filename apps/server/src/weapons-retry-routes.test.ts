import { describe, expect, setSystemTime, test } from "bun:test";

import {
	ada,
	ben,
	database,
	keysFor,
	merc,
	postReport,
	ROCKET_LAUNCHER,
	reportBody,
	setTotalsDown,
	totalsOf,
	useWeaponsRoutes,
} from "./weapons-routes-harness";

// A weapon report that was cut off half way: its retry goes on with the mercs
// that were not counted yet, and names every rank once.

useWeaponsRoutes();

const REPORTS = "renown_weapon_reports";
const RANK_ONE = "weapon:rocket-launcher:1";

const twoMercs = () =>
	reportBody([
		merc(ada.steamId, { defindex: ROCKET_LAUNCHER, kills: 200 }),
		merc(ben.steamId, { defindex: ROCKET_LAUNCHER, kills: 200 }),
	]);

function killsOf(steamId: string) {
	return totalsOf(steamId)?.counts["rocket-launcher"]?.kills;
}

describe("A weapon report cut off half way", () => {
	test("an error on the second merc costs the first one no rank", async () => {
		const body = twoMercs();
		setTotalsDown(ben.steamId);
		expect((await postReport(body)).status).toBe(503);
		setTotalsDown(false);

		const retry = await postReport(body);
		expect(retry.status).toBe(200);
		expect(keysFor(retry.data.news, ada.steamId)).toEqual([RANK_ONE]);
		expect(keysFor(retry.data.news, ben.steamId)).toEqual([RANK_ONE]);
		// Nobody is counted twice.
		expect(killsOf(ada.steamId)).toBe(200);
		expect(killsOf(ben.steamId)).toBe(200);
		// The answer is kept, as for any report.
		expect((await postReport(body)).data).toEqual(retry.data);
	});

	test("a retry without the mercs who left still names their ranks", async () => {
		const body = twoMercs();
		setTotalsDown(ben.steamId);
		expect((await postReport(body)).status).toBe(503);
		setTotalsDown(false);

		// Everybody left: the game server only asks what the report gave.
		const asked = { ...body, players: [] };
		const retry = await postReport(asked);
		expect(retry.status).toBe(200);
		expect(keysFor(retry.data.news, ada.steamId)).toEqual([RANK_ONE]);
		expect((await postReport(asked)).data).toEqual(retry.data);
		expect(killsOf(ada.steamId)).toBe(200);
	});

	test("a restart half way: the retry waits a minute, then counts the rest", async () => {
		const body = twoMercs();
		// What the API leaves behind when it stops after the first merc.
		setTotalsDown(ben.steamId);
		await postReport(body);
		setTotalsDown(false);
		const [row] = database.documents(REPORTS);
		const startedAt = Date.now();
		database.seed(REPORTS, [{ ...row, claimedAt: startedAt }]);

		// It may still be counting: "try again", not "nothing new".
		expect((await postReport(body)).status).toBe(503);
		expect(killsOf(ben.steamId)).toBeUndefined();

		setSystemTime(new Date(startedAt + 60_000));
		const retry = await postReport(body);
		expect(retry.status).toBe(200);
		expect(keysFor(retry.data.news, ada.steamId)).toEqual([RANK_ONE]);
		expect(keysFor(retry.data.news, ben.steamId)).toEqual([RANK_ONE]);
		expect(killsOf(ada.steamId)).toBe(200);
		expect(killsOf(ben.steamId)).toBe(200);
	});

	test("a report from before the parts were kept is not counted again", async () => {
		const body = twoMercs();
		database.seed(REPORTS, [
			{ _id: `${body.serverId}:${body.reportId}`, createdAt: new Date() },
		]);
		const answer = await postReport(body);
		expect(answer.status).toBe(200);
		expect(answer.data.news).toEqual([]);
		expect(totalsOf(ada.steamId)).toBeUndefined();
	});
});
