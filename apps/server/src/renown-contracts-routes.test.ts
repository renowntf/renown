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

// Route invariants of custom contracts and of spell imprints bought on the
// site, which cost Australium bars only (#178).

useRenownRoutes();

describe("Renown route invariants", () => {
	beforeEach(resetRouteInvariants);

	test("accepts a custom contract only after an admin configures its ID and target", async () => {
		const customContractId = "admin-protect-engineer";
		const customProgress = [
			{ completed: false, id: customContractId, progress: 3 },
		];
		const syncHeaders = { authorization: `Bearer ${syncToken}` };

		const beforeConfiguration = await postJson(
			"/api/renown/server-sync",
			makePayload({ contracts: customProgress, mode: "expedition" }),
			syncHeaders
		);
		expect(beforeConfiguration.status).toBe(400);
		expect(await beforeConfiguration.json()).toEqual({
			error: "Snapshot contains an unknown contract",
		});

		setSession({
			user: { id: "admin-1", name: "Renown Admin", role: "admin" },
		});
		const configuration = await postJson("/api/renown/admin/config", {
			contracts: [
				{
					actorField: "userid",
					actorType: "userid",
					amountField: "",
					cadence: "season",
					displayName: "Protect the engineers",
					event: "player_death",
					filters: { objective: "protect-engineer" },
					id: customContractId,
					map: "mvm_rottenburg",
					mission: "protect-engineer",
					mode: "expedition",
					rewards: {
						badge: "",
						bonusXp: 0,
						cosmetic: "",
						title: "",
					},
					target: 10,
				},
			],
			mapContracts: { mvm_rottenburg: [customContractId] },
			season: {
				endDate: null,
				id: "season-0",
				label: "Season 0",
				number: 0,
				passLevels: 100,
				startDate: "2026-08-31",
			},
			version: null,
		});
		expect(configuration.status).toBe(202);
		expect(database.documents("renown_game_config")[0]).toMatchObject({
			operation: { dailyExpeditionCount: 2, maxPlayers: 6, minPlayers: 1 },
		});
		const loadedConfig = await request("/api/renown/admin/config");
		expect(loadedConfig.status).toBe(200);
		expect(await loadedConfig.json()).toMatchObject({
			seasonPassRewards: expect.arrayContaining([
				expect.objectContaining({ level: 1 }),
			]),
		});

		setSession(null);
		const accepted = await postJson(
			"/api/renown/server-sync",
			makePayload({ contracts: customProgress, mode: "expedition" }),
			syncHeaders
		);
		expect(accepted.status).toBe(202);
		expect(await accepted.json()).toMatchObject({
			accepted: true,
			contracts: 1,
		});

		const storedProgress = database
			.documents("renown_server_progress")
			.find((entry) => entry.steamId === defaultPayload.steamId);
		expect(storedProgress?.contracts).toEqual(customProgress);

		const overTarget = await postJson(
			"/api/renown/server-sync",
			makePayload({
				contracts: [{ completed: false, id: customContractId, progress: 11 }],
				mode: "expedition",
				sequence: 2,
			}),
			syncHeaders
		);
		expect(overTarget.status).toBe(400);
		expect(await overTarget.json()).toEqual({
			error: "Contract progress exceeds its goal",
		});
	});

	test("an imprint costs Australium bars and never the old spell balance", async () => {
		const steamId = defaultPayload.steamId;
		const now = new Date();
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId: "merc-1" },
		]);
		database.seed("renown_server_progress", [
			{
				serverId: "missions-01",
				steamId,
				syncedAt: now,
				xp: { spellShards: 96 },
			},
		]);
		database.seed("renown_cosmetics", [
			{
				_id: steamId,
				bars: 12,
				createdAt: now,
				credited: [],
				creditCount: 0,
				equipped: {},
				owned: [],
				updatedAt: now,
			},
		]);
		setSession({ user: { id: "merc-1", name: "Merc" } });

		// Off by default: the answer production has always given, no write.
		const refused = await postJson("/api/renown/spell-shop/purchase", {
			itemId: "spell-fireball",
			slot: "primary",
		});
		expect(refused.status).toBe(503);
		expect(await refused.json()).toEqual({
			error: "Could not persist spell imprint",
		});
		expect(database.documents("renown_spell_loadouts")).toHaveLength(0);

		testEnv.RENOWN_WEB_SPELL_PURCHASES = "on";
		// Fireball costs 8 bars; the merc has 12.
		const purchase = await postJson("/api/renown/spell-shop/purchase", {
			itemId: "spell-fireball",
			slot: "primary",
		});
		expect(purchase.status).toBe(202);
		const bought = (await purchase.json()) as Record<string, unknown>;
		expect(bought).toMatchObject({
			bars: 4,
			itemId: "spell-fireball",
			ownedSpellItems: ["spell-fireball"],
			slot: "primary",
		});
		expect("spellShards" in bought).toBe(false);
		expect(database.documents("renown_cosmetics")[0]).toMatchObject({
			bars: 4,
			spells: ["imprint:spell-fireball"],
		});
		expect(
			database
				.documents("renown_bar_ledger")
				.map((entry) => [entry.key, entry.amount])
		).toEqual([["buy:imprint:spell-fireball", -8]]);
		// The old balance is untouched and no old-style record is written.
		expect(database.documents("renown_spell_loadouts")).toHaveLength(0);
		expect(database.documents("renown_server_progress")[0]?.xp).toMatchObject({
			spellShards: 96,
		});

		// The game server that speaks bars sees the imprint and the balance.
		const playerConfig = await request(
			`/api/renown/player-config?serverId=teufort-01&steamId=${steamId}&currency=bars&shards=0`,
			{ headers: { authorization: `Bearer ${syncToken}` } }
		);
		expect(playerConfig.status).toBe(200);
		expect(await playerConfig.json()).toMatchObject({
			bars: 4,
			ownedSpellItems: ["spell-fireball"],
		});
		const profile = await request("/api/renown/profile");
		expect(profile.status).toBe(200);
		const shown = (await profile.json()) as Record<string, unknown>;
		expect(shown).toMatchObject({ ownedSpellItems: ["spell-fireball"] });
		expect("spellShards" in shown).toBe(false);

		const duplicate = await postJson("/api/renown/spell-shop/purchase", {
			itemId: "spell-fireball",
			slot: "secondary",
		});
		expect(duplicate.status).toBe(409);
		expect(await duplicate.json()).toEqual({
			error: "You already own that imprint",
		});

		// Bats costs 9 bars: 4 is not enough, and nothing is spent.
		const poor = await postJson("/api/renown/spell-shop/purchase", {
			itemId: "spell-bats",
			slot: "primary",
		});
		expect(poor.status).toBe(409);
		expect(await poor.json()).toEqual({ error: "Not enough Australium bars" });
		expect(database.documents("renown_cosmetics")[0]).toMatchObject({
			bars: 4,
		});
	});
});
