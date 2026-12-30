import { describe, expect, test } from "bun:test";

import {
	ada,
	ben,
	DIRECT_HIT,
	database,
	keysFor,
	merc,
	report,
	request,
	totalsOf,
	useWeaponsRoutes,
} from "./weapons-routes-harness";

// The weapon goals went up (#216): a merc keeps every rank and count from
// before, and the ranks after it ask for the new goals.

useWeaponsRoutes();

interface PublicWeapon {
	goal: number;
	progress: number;
	rank: number;
}

async function directHitOf(steamId: string): Promise<PublicWeapon | undefined> {
	const response = await request(`/api/renown/weapons/player/${steamId}`);
	expect(response.status).toBe(200);
	const data = (await response.json()) as {
		weapons: Record<string, PublicWeapon>;
	};
	return data.weapons["direct-hit"];
}

/** 300 kills: Rank II before, Rank I under the goals of today. */
function seedBefore(paid: string[]): void {
	database.seed("renown_weapon_mastery", [
		{
			_id: ada.steamId,
			counts: { "direct-hit": { kills: 300 } },
			paid,
			steamId: ada.steamId,
		},
	]);
}

const PAID = ["weapon:direct-hit:1", "weapon:direct-hit:2"];

describe("Weapon ranks from before the goals went up", () => {
	test("they show before any new report, with the next goal of today", async () => {
		seedBefore(PAID);
		expect(await directHitOf(ada.steamId)).toMatchObject({
			goal: 75,
			progress: 0,
			rank: 2,
		});
	});

	test("the first report puts them on record, and no rank pays twice", async () => {
		seedBefore(PAID);
		// 25 giants were Rank III before; now it takes 75.
		const hit = (giants: number) => [
			merc(ada.steamId, { defindex: DIRECT_HIT, giants }),
		];
		expect(await report(hit(25))).toEqual([]);
		expect(database.documents("renown_weapon_mastery")[0]).toMatchObject({
			keptRanks: { "direct-hit": 2 },
		});
		expect(await directHitOf(ada.steamId)).toMatchObject({
			goal: 75,
			progress: 25,
			rank: 2,
		});
		expect(keysFor(await report(hit(50)), ada.steamId)).toEqual([
			"weapon:direct-hit:3",
		]);
		expect(totalsOf(ada.steamId)?.counts["direct-hit"]).toEqual({
			giants: 75,
			kills: 300,
		});
	});

	test("a rank reached before but not paid yet is still paid", async () => {
		seedBefore(["weapon:direct-hit:1"]);
		const news = await report([
			merc(ada.steamId, { defindex: DIRECT_HIT, kills: 1 }),
		]);
		expect(keysFor(news, ada.steamId)).toEqual(["weapon:direct-hit:2"]);
	});

	test("a new merc starts under the goals of today", async () => {
		const sixty = () =>
			report([merc(ben.steamId, { defindex: DIRECT_HIT, kills: 60 })]);
		expect(await sixty()).toEqual([]);
		// Not on the second report either: 120 kills would be Rank I before.
		expect(await sixty()).toEqual([]);
		expect(await directHitOf(ben.steamId)).toMatchObject({
			goal: 200,
			progress: 120,
			rank: 0,
		});
	});
});
