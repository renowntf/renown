import { beforeEach, describe, expect, test } from "bun:test";

import {
	database,
	defaultPayload,
	makePayload,
	postJson,
	request,
	resetRouteInvariants,
	setSession,
	syncToken,
	testEnv,
	useRenownRoutes,
} from "./renown-routes-harness";
import { syncXp } from "./test-helpers/sync-payload";

// Route invariants of the portal reads: the public bootstrap, the loadout a
// game server reported, the store and the private progression endpoint.

useRenownRoutes();

describe("Renown route invariants", () => {
	beforeEach(resetRouteInvariants);

	test("serves one public bootstrap with live servers and ranked leaderboards and no session data", async () => {
		const steamId = defaultPayload.steamId;
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId: "merc-1" },
		]);
		database.seed("renown_server_progress", [
			{
				map: "mvm_rottenburg",
				mode: "rift",
				serverId: "missions-01",
				steamId,
				syncedAt: new Date(),
				xp: { career: 26_250, careerLevel: 32, spellShards: 96 },
			},
		]);
		database.seed("renown_leaderboard_entries", [
			{
				displayName: "Slow merc",
				mapId: "mvm_rottenburg",
				mode: "rift",
				scope: "mission",
				unit: "seconds",
				updatedAt: new Date(Date.now() - 60_000),
				value: 900,
			},
			{
				displayName: "Fast merc",
				mapId: "mvm_rottenburg",
				mode: "rift",
				scope: "mission",
				unit: "seconds",
				updatedAt: new Date(),
				value: 300,
			},
			{
				displayName: "Low level",
				mapId: "global",
				mode: "global",
				scope: "career",
				unit: "level",
				updatedAt: new Date(Date.now() - 60_000),
				value: 4,
			},
			{
				displayName: "High level",
				mapId: "global",
				mode: "global",
				scope: "career",
				unit: "level",
				updatedAt: new Date(),
				value: 40,
			},
		]);
		setSession({ user: { id: "merc-1", name: "Signed-in merc" } });

		const response = await request("/api/renown/bootstrap");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toContain("public");
		const data = (await response.json()) as {
			generatedAt: string;
			snapshot: {
				activity: { id: string; players: number }[];
				leaderboards: Record<string, { displayName: string; rank: number }[]>;
				profile: { displayName: string; spellShards: number };
				progression: { careerLevel: number };
			};
		};
		expect(Number.isNaN(Date.parse(data.generatedAt))).toBe(false);
		expect(data.snapshot.activity).toEqual([
			expect.objectContaining({ id: "missions-01", players: 1 }),
		]);
		expect(
			data.snapshot.leaderboards.mission?.map((entry) => entry.displayName)
		).toEqual(["Fast merc", "Slow merc"]);
		expect(
			data.snapshot.leaderboards.career?.map((entry) => entry.displayName)
		).toEqual(["High level", "Low level"]);
		// The public payload never reflects the caller's own account.
		expect(data.snapshot.profile.displayName).not.toBe("Signed-in merc");
		expect(data.snapshot.profile.spellShards).not.toBe(96);
		expect(data.snapshot.progression.careerLevel).not.toBe(32);
	});

	test("the backpack and loadout are what the game server reported, and nothing before that", async () => {
		const steamId = defaultPayload.steamId;
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId: "merc-1" },
		]);
		setSession({ user: { id: "merc-1", name: "Real merc" } });
		const headers = { authorization: `Bearer ${syncToken}` };
		const owned = async () => {
			const me = (await (await request("/api/renown/me")).json()) as {
				profile: Record<string, unknown>;
			};
			const profile = (await (
				await request("/api/renown/profile")
			).json()) as Record<string, unknown>;
			const pick = (from: Record<string, unknown>) => ({
				equippedSpell: from.equippedSpell,
				spellTokens: from.spellTokens,
				tokens: from.tokens,
			});
			// Both ways to read a profile agree.
			expect(pick(me.profile)).toEqual(pick(profile));
			return pick(profile);
		};

		// No game server has reported on this player: nothing is made up.
		expect(await owned()).toEqual({
			equippedSpell: null,
			spellTokens: [],
			tokens: {},
		});

		const first = await postJson(
			"/api/renown/server-sync",
			makePayload({
				inventory: {
					equippedSpell: "bats",
					spellTokens: { bats: 2, fireball: 1, not_a_spell: 4 },
					tokens: {
						"class:freelance:soldier": 12,
						"weapon:mercenary:primary": 1,
					},
				},
			}),
			headers
		);
		expect(first.status).toBe(202);
		expect(await owned()).toEqual({
			equippedSpell: "bats",
			spellTokens: ["fireball", "bats"],
			tokens: { "class:freelance:soldier": 12, "weapon:mercenary:primary": 1 },
		});

		// A plugin older than the field leaves the last report in place.
		const older = await postJson(
			"/api/renown/server-sync",
			makePayload({ sequence: 2 }),
			headers
		);
		expect(older.status).toBe(202);
		expect((await owned()).tokens).toEqual({
			"class:freelance:soldier": 12,
			"weapon:mercenary:primary": 1,
		});

		// The player used the last Bats token: it is no longer equipped.
		const spent = await postJson(
			"/api/renown/server-sync",
			makePayload({
				inventory: {
					equippedSpell: "bats",
					spellTokens: { fireball: 1 },
					tokens: {},
				},
				sequence: 3,
			}),
			headers
		);
		expect(spent.status).toBe(202);
		expect(await owned()).toEqual({
			equippedSpell: null,
			spellTokens: ["fireball"],
			tokens: {},
		});

		// A token key the game cannot have is refused.
		const forged = await postJson(
			"/api/renown/server-sync",
			makePayload({
				inventory: {
					equippedSpell: null,
					spellTokens: {},
					tokens: { "class:legendary:soldier": 1 },
				},
				sequence: 4,
			}),
			headers
		);
		expect(forged.status).toBe(400);
	});

	test("the backpack holds the tokens of every server the merc played on (#273)", async () => {
		const steamId = defaultPayload.steamId;
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId: "merc-1" },
		]);
		setSession({ user: { id: "merc-1", name: "Real merc" } });
		const headers = { authorization: `Bearer ${syncToken}` };
		const sync = (
			serverId: string,
			tokens: Record<string, number>,
			sequence = 1
		) =>
			postJson(
				"/api/renown/server-sync",
				makePayload({
					inventory: { equippedSpell: null, spellTokens: {}, tokens },
					sequence,
					serverId,
				}),
				headers
			);
		const tokens = async () =>
			(
				(await (await request("/api/renown/profile")).json()) as {
					tokens: Record<string, number>;
				}
			).tokens;

		expect(
			(await sync("teufort-01", { "class:freelance:soldier": 2 })).status
		).toBe(202);
		expect(
			(
				await sync("expeditions-01", {
					"class:freelance:soldier": 3,
					"weapon:mercenary:primary": 1,
				})
			).status
		).toBe(202);
		expect(await tokens()).toEqual({
			"class:freelance:soldier": 5,
			"weapon:mercenary:primary": 1,
		});

		// One server now holds none: the other server's stay, and the drop is
		// kept with what that server held, to trace and put back.
		expect((await sync("teufort-01", {}, 2)).status).toBe(202);
		expect(await tokens()).toEqual({
			"class:freelance:soldier": 3,
			"weapon:mercenary:primary": 1,
		});
		expect(database.documents("renown_inventory_drops")).toEqual([
			expect.objectContaining({ sequence: 2, serverId: "teufort-01", steamId }),
		]);
	});

	test("the store lists nothing while nothing can be delivered", async () => {
		const portal = (await (await request("/api/renown/portal")).json()) as {
			shopItems: unknown[];
			spellShop: unknown[];
		};
		expect(portal.shopItems).toEqual([]);
		// Spells are paid with shards earned in the game, and they do work.
		expect(portal.spellShop.length).toBeGreaterThan(0);
	});

	test("says whether spells can be bought on the website", async () => {
		const flag = async () =>
			(
				(await (await request("/api/renown/portal")).json()) as {
					webSpellPurchases: boolean;
				}
			).webSpellPurchases;
		expect(await flag()).toBe(false);
		testEnv.RENOWN_WEB_SPELL_PURCHASES = "on";
		try {
			expect(await flag()).toBe(true);
		} finally {
			testEnv.RENOWN_WEB_SPELL_PURCHASES = "off";
		}
	});

	test("keeps personal progression on a private endpoint that shared caches cannot store", async () => {
		const steamId = defaultPayload.steamId;
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId: "merc-1" },
		]);

		const anonymous = await request("/api/renown/me");
		expect(anonymous.status).toBe(401);
		expect(anonymous.headers.get("cache-control")).toBe("private, no-store");

		const sync = await postJson("/api/renown/server-sync", makePayload(), {
			authorization: `Bearer ${syncToken}`,
		});
		expect(sync.status).toBe(202);
		setSession({ user: { id: "merc-1", name: "Real merc" } });

		const me = await request("/api/renown/me");
		expect(me.status).toBe(200);
		expect(me.headers.get("cache-control")).toBe("private, no-store");
		expect(await me.json()).toMatchObject({
			defaultStats: { creditsCollected: 2200, kills: 42 },
			profile: { displayName: "Real merc" },
			progression: { careerLevel: 32, seasonLevel: 18 },
		});
		// One currency (#178): the old spell balance the sync carries is
		// shown nowhere.
		const { profile, progression } = (await (
			await request("/api/renown/me")
		).json()) as { profile: object; progression: object };
		expect("spellShards" in profile).toBe(false);
		expect("spellShards" in progression).toBe(false);

		const portal = await request("/api/renown/portal");
		expect(portal.status).toBe(200);
		expect(portal.headers.get("cache-control")).toBe("private, no-store");
		setSession(null);
		const publicPortal = await request("/api/renown/portal");
		expect(publicPortal.headers.get("cache-control")).toContain("public");
	});

	test("the boards rank a merc by the XP of every server (#15, #133)", async () => {
		const headers = { authorization: `Bearer ${syncToken}` };
		const board = (scope: string) =>
			database
				.documents("renown_leaderboard_entries")
				.find((entry) => entry.scope === scope);
		const busy = syncXp(30_000, 30_000);
		const first = await postJson(
			"/api/renown/server-sync",
			makePayload({ serverId: "teufort-01", xp: busy }),
			headers
		);
		expect(first.status).toBe(202);
		expect(board("career")).toMatchObject({
			value: busy.careerLevel,
			xp: 30_000,
		});
		expect(board("season")).toMatchObject({ value: busy.seasonPassLevel });
		// The merc's first sync on a second server, far behind.
		const quiet = await postJson(
			"/api/renown/server-sync",
			makePayload({
				serverId: "expeditions-01",
				xp: syncXp(200, 0),
			}),
			headers
		);
		expect(quiet.status).toBe(202);
		expect(board("career")).toMatchObject({
			// With the 100 XP of the daily duty card the first run punched.
			value: syncXp(30_300).careerLevel,
			xp: 30_300,
		});
		expect(board("season")).toMatchObject({ value: busy.seasonPassLevel });
		// XP earned there later adds to the first server's.
		const ahead = syncXp(40_000, 31_000);
		await postJson(
			"/api/renown/server-sync",
			makePayload({
				sequence: 2,
				serverId: "expeditions-01",
				xp: ahead,
			}),
			headers
		);
		expect(board("career")).toMatchObject({
			value: syncXp(70_100).careerLevel,
			xp: 70_100,
		});
		expect(board("season")).toMatchObject({ xp: 61_100 });
	});
});
