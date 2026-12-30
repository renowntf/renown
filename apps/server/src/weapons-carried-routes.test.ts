import { describe, expect, test } from "bun:test";
import { WEAPON_JOB_COUNTERS } from "@renown/game-data";

import {
	ada,
	database,
	keysFor,
	merc,
	postReport,
	report,
	reportBody,
	request,
	totalsOf,
	useWeaponsRoutes,
} from "./weapons-routes-harness";

// The items whose steps changed to their own job (#64): the new counters are
// stored, and what a merc earned under the older rules stays.

useWeaponsRoutes();

const CHARGIN_TARGE = 131;
const FESTIVE_BUFF_BANNER = 1001;
/** What a game server that counts the items' jobs says in its reports. */
const NEW_PLUGIN = { counters: WEAPON_JOB_COUNTERS };

interface PublicWeapon {
	goal: number;
	progress: number;
	rank: number;
	strangeCount: number;
}

async function weaponOf(
	steamId: string,
	id: string
): Promise<PublicWeapon | undefined> {
	const response = await request(`/api/renown/weapons/player/${steamId}`);
	expect(response.status).toBe(200);
	const data = (await response.json()) as {
		weapons: Record<string, PublicWeapon>;
	};
	return data.weapons[id];
}

function seedTarge(paid: string[]): void {
	database.seed("renown_weapon_mastery", [
		{
			_id: ada.steamId,
			counts: { "chargin-targe": { worn: 600, wornGiants: 10 } },
			paid,
			steamId: ada.steamId,
		},
	]);
}

const TARGE_PAID = ["weapon:chargin-targe:1", "weapon:chargin-targe:2"];

describe("Weapon mastery by the item's own job", () => {
	test("a banner's allies are counted, capped and ranked", async () => {
		const news = await report(
			[
				merc(ada.steamId, {
					allies: 5000,
					charges: 100,
					defindex: FESTIVE_BUFF_BANNER,
				}),
			],
			NEW_PLUGIN
		);
		expect(totalsOf(ada.steamId)?.counts).toEqual({
			"buff-banner": { allies: 1000, charges: 100 },
		});
		expect(keysFor(news, ada.steamId)).toEqual([
			"weapon:buff-banner:1",
			"weapon:buff-banner:2",
			"weapon:buff-banner:3",
		]);
	});

	test("a merc's older progress shows before any new report", async () => {
		seedTarge(TARGE_PAID);
		expect(await weaponOf(ada.steamId, "chargin-targe")).toMatchObject({
			goal: 500,
			progress: 200,
			rank: 2,
			strangeCount: 600,
		});
	});

	test("the first report of a new game server puts it on record, and no rank pays twice", async () => {
		seedTarge(TARGE_PAID);
		const targe = (counts: Record<string, number>) => [
			merc(ada.steamId, { defindex: CHARGIN_TARGE, ...counts }),
		];
		// Robots carried no longer move the steps: only charges do.
		expect(await report(targe({ worn: 2000, wornGiants: 100 }), NEW_PLUGIN))
			.toEqual([]);
		expect(await weaponOf(ada.steamId, "chargin-targe")).toMatchObject({
			progress: 200,
			rank: 2,
			strangeCount: 600,
		});
		const news = await report(targe({ uses: 300 }), NEW_PLUGIN);
		expect(keysFor(news, ada.steamId)).toEqual(["weapon:chargin-targe:3"]);
		expect(await weaponOf(ada.steamId, "chargin-targe")).toMatchObject({
			rank: 3,
			strangeCount: 900,
		});
		// The counts stay what the game servers counted.
		expect(totalsOf(ada.steamId)?.counts["chargin-targe"]).toEqual({
			uses: 300,
			worn: 2600,
			wornGiants: 110,
		});
	});

	test("a game server not updated yet still moves the older steps", async () => {
		seedTarge(TARGE_PAID);
		const news = await report([
			merc(ada.steamId, { defindex: CHARGIN_TARGE, wornGiants: 15 }),
		]);
		expect(keysFor(news, ada.steamId)).toEqual(["weapon:chargin-targe:3"]);
	});

	test("a new merc starts from nothing, so carrying an item earns no rank", async () => {
		const news = await report(
			[merc(ada.steamId, { defindex: CHARGIN_TARGE, worn: 500 })],
			NEW_PLUGIN
		);
		expect(news).toEqual([]);
		expect(await weaponOf(ada.steamId, "chargin-targe")).toBeUndefined();
	});

	test("a broken counters field is refused", async () => {
		const answer = await postReport(
			reportBody([merc(ada.steamId, { defindex: CHARGIN_TARGE, uses: 1 })], {
				counters: "many",
			})
		);
		expect(answer.status).toBe(400);
	});
});
