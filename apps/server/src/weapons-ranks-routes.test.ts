import { describe, expect, test } from "bun:test";
import { WEAPON_NEWS_MAX } from "@renown/game-data";

import {
	ada,
	ben,
	BLACK_BOX,
	DIRECT_HIT,
	FESTIVE_ROCKET_LAUNCHER,
	keysFor,
	merc,
	postReport,
	report,
	reportBody,
	ROCKET_LAUNCHER,
	rocketToFour,
	totalsOf,
	useWeaponsRoutes,
} from "./weapons-routes-harness";

// The ranks a weapon report pays: once each, at most eight an answer, the
// Master title at Rank V, and news for each merc in the report.

useWeaponsRoutes();

describe("Reporting weapons", () => {
	test("a rank is paid once, whichever server reports next", async () => {
		expect(
			await report([
				merc(ada.steamId, { defindex: ROCKET_LAUNCHER, kills: 190 }),
			])
		).toEqual([]);
		const reached = await report([
			merc(ada.steamId, { defindex: ROCKET_LAUNCHER, kills: 10 }),
		]);
		expect(keysFor(reached, ada.steamId)).toEqual(["weapon:rocket-launcher:1"]);
		expect(
			await report([merc(ada.steamId, { defindex: ROCKET_LAUNCHER, kills: 5 })])
		).toEqual([]);
		expect(
			await report(
				[merc(ada.steamId, { defindex: ROCKET_LAUNCHER, kills: 5 })],
				{ serverId: "expeditions-01" }
			)
		).toEqual([]);
		expect(totalsOf(ada.steamId)?.paid).toEqual(["weapon:rocket-launcher:1"]);
	});

	test("two reports at once never announce the same rank twice", async () => {
		const answers = await Promise.all(
			["teufort-01", "expeditions-01", "teufort-01"].map((serverId) =>
				postReport(
					reportBody(
						[merc(ada.steamId, { defindex: ROCKET_LAUNCHER, kills: 70 })],
						{ serverId }
					)
				)
			)
		);
		for (const answer of answers) {
			expect(answer.status).toBe(200);
		}
		const keys = answers.flatMap((answer) =>
			keysFor(answer.data.news, ada.steamId)
		);
		expect(keys).toEqual(["weapon:rocket-launcher:1"]);
		expect(totalsOf(ada.steamId)?.counts["rocket-launcher"]).toEqual({
			kills: 210,
		});
		expect(totalsOf(ada.steamId)?.paid).toEqual(["weapon:rocket-launcher:1"]);
	});

	test("an answer carries at most eight ranks, lower ranks first", async () => {
		const news = await report([
			merc(
				ada.steamId,
				rocketToFour,
				{ defindex: DIRECT_HIT, giants: 150, kills: 1500 },
				{ defindex: BLACK_BOX, giants: 75, kills: 1500, tankDamage: 350_000 }
			),
		]);
		expect(WEAPON_NEWS_MAX).toBe(8);
		expect(keysFor(news, ada.steamId)).toEqual([
			"weapon:rocket-launcher:1",
			"weapon:direct-hit:1",
			"weapon:black-box:1",
			"weapon:rocket-launcher:2",
			"weapon:direct-hit:2",
			"weapon:black-box:2",
			"weapon:rocket-launcher:3",
			"weapon:direct-hit:3",
		]);
		expect(news[0]?.strikes.reduce((sum, strike) => sum + strike.xp, 0)).toBe(
			3 * 100 + 3 * 200 + 2 * 300
		);
		// The rest come with the next report, even one with nothing new.
		const rest = await report([merc(ada.steamId)]);
		expect(keysFor(rest, ada.steamId)).toEqual([
			"weapon:black-box:3",
			"weapon:rocket-launcher:4",
			"weapon:direct-hit:4",
			"weapon:black-box:4",
		]);
		expect(await report([merc(ada.steamId)])).toEqual([]);
		expect(totalsOf(ada.steamId)?.paid).toHaveLength(12);
	});

	test("Rank V gives the weapon's Master title", async () => {
		await report([merc(ada.steamId, rocketToFour)]);
		// 1,500 kills are the most one report may carry.
		for (let sent = 0; sent < 2; sent += 1) {
			expect(
				await report([
					merc(ada.steamId, { defindex: ROCKET_LAUNCHER, kills: 1500 }),
				])
			).toEqual([]);
		}
		const news = await report([
			merc(ada.steamId, { defindex: FESTIVE_ROCKET_LAUNCHER, kills: 500 }),
		]);
		expect(news).toEqual([
			{
				steamId: ada.steamId,
				strikes: [
					{
						key: "weapon:rocket-launcher:5",
						name: "Rocket Launcher V: Mastered",
						title: "Rocket Launcher Master",
						xp: 1000,
					},
				],
			},
		]);
	});

	test("each merc in a report gets their own news; a merc listed twice is one", async () => {
		const news = await report([
			merc(ada.steamId, { defindex: ROCKET_LAUNCHER, kills: 100 }),
			merc(ben.steamId, { defindex: DIRECT_HIT, kills: 10 }),
			merc(ada.steamId, { defindex: ROCKET_LAUNCHER, kills: 100 }),
		]);
		expect(news).toEqual([
			{
				steamId: ada.steamId,
				strikes: [
					{
						key: "weapon:rocket-launcher:1",
						name: "Rocket Launcher I: Issued",
						title: "",
						xp: 100,
					},
				],
			},
		]);
		expect(totalsOf(ada.steamId)?.counts["rocket-launcher"]).toEqual({
			kills: 200,
		});
		expect(totalsOf(ben.steamId)?.counts["direct-hit"]).toEqual({ kills: 10 });
	});
});
