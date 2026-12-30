import { describe, expect, test } from "bun:test";
import { strangeRankName } from "@renown/game-data";

import {
	ada,
	cy,
	DIRECT_HIT,
	database,
	merc,
	report,
	request,
	ROCKET_LAUNCHER,
	rocketToFour,
	setSession,
	useWeaponsRoutes,
} from "./weapons-routes-harness";

// Reading weapon mastery: a merc's own ranks and counts, and the public
// ranks anybody reads.

useWeaponsRoutes();

interface OwnAnswer {
	held: string[];
	titles: string[];
	weapons: Record<
		string,
		{
			counts: Record<string, number>;
			goal: number;
			progress: number;
			rank: number;
			strange: string;
			strangeCount: number;
		}
	>;
}

interface PublicAnswer {
	titles: string[];
	weapons: Record<string, Record<string, unknown>>;
}

async function getJson<T>(
	path: string
): Promise<{ data: T; response: Response }> {
	const response = await request(path);
	expect(response.status).toBe(200);
	return { data: (await response.json()) as T, response };
}

describe("Reading weapon mastery", () => {
	test("a guest has no own weapon mastery", async () => {
		const response = await request("/api/renown/weapons");
		expect(response.status).toBe(401);
		expect(response.headers.get("cache-control")).toBe("private, no-store");
	});

	test("a merc with no linked Steam ID has none", async () => {
		setSession({ user: { id: cy.id, name: cy.name } });
		const { data, response } = await getJson<OwnAnswer>("/api/renown/weapons");
		expect(data).toEqual({ held: [], titles: [], weapons: {} });
		expect(response.headers.get("cache-control")).toBe("private, no-store");
	});

	test("a merc reads their own ranks, counts, held keys and titles", async () => {
		await report([merc(ada.steamId, rocketToFour)]);
		for (let sent = 0; sent < 2; sent += 1) {
			await report([
				merc(ada.steamId, { defindex: ROCKET_LAUNCHER, kills: 1500 }),
			]);
		}
		await report([
			merc(
				ada.steamId,
				{ defindex: ROCKET_LAUNCHER, kills: 500 },
				{ defindex: DIRECT_HIT, kills: 30 }
			),
		]);
		setSession({ user: { id: ada.id, name: ada.name } });
		const { data, response } = await getJson<OwnAnswer>("/api/renown/weapons");
		expect(response.headers.get("cache-control")).toBe("private, no-store");
		expect(data.weapons).toEqual({
			"direct-hit": {
				counts: { kills: 30 },
				goal: 200,
				progress: 30,
				rank: 0,
				strange: strangeRankName(30),
				strangeCount: 30,
			},
			"rocket-launcher": {
				counts: { giants: 75, kills: 5000, tankDamage: 500_000 },
				goal: 0,
				progress: 0,
				rank: 5,
				strange: strangeRankName(5000),
				strangeCount: 5000,
			},
		});
		expect(data.held).toEqual(
			[1, 2, 3, 4, 5].map((r) => `weapon:rocket-launcher:${r}`)
		);
		expect(data.titles).toEqual(["Rocket Launcher Master"]);
	});

	test("anybody reads a merc's ranks, never the counts", async () => {
		await report([merc(ada.steamId, rocketToFour)]);
		const { data, response } = await getJson<PublicAnswer>(
			`/api/renown/weapons/player/${ada.steamId}`
		);
		expect(response.headers.get("cache-control")).toContain("public");
		expect(data).toEqual({
			titles: [],
			weapons: {
				"rocket-launcher": {
					goal: 5000,
					progress: 1500,
					rank: 4,
					strange: strangeRankName(1500),
					strangeCount: 1500,
				},
			},
		});
		expect(JSON.stringify(data)).not.toContain("counts");

		const unknown = await getJson<PublicAnswer>(
			"/api/renown/weapons/player/76561198000007999"
		);
		expect(unknown.data).toEqual({ titles: [], weapons: {} });
		expect(
			(await request("/api/renown/weapons/player/not-a-steam-id")).status
		).toBe(400);
	});

	test("a stored merc with broken fields does not break the read", async () => {
		database.seed("renown_weapon_mastery", [
			{
				_id: ada.steamId,
				counts: {
					"made-up-weapon": { kills: 50 },
					"rocket-launcher": { crits: "many", kills: 60.7 },
					shotgun: "lots",
				},
				paid: ["weapon:rocket-launcher:1", "nonsense", 7],
				steamId: ada.steamId,
			},
		]);
		const { data } = await getJson<PublicAnswer>(
			`/api/renown/weapons/player/${ada.steamId}`
		);
		expect(Object.keys(data.weapons)).toEqual(["rocket-launcher"]);
		expect(data.weapons["rocket-launcher"]).toMatchObject({
			rank: 1,
			strangeCount: 60,
		});
		expect(data.titles).toEqual([]);
	});
});
