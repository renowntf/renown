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

// Route invariants of custom contracts and Spell Shard spending.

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
		});
		expect(configuration.status).toBe(202);
		expect(database.documents("renown_game_config")[0]).toMatchObject({
			operation: { dailyExpeditionCount: 2, maxPlayers: 10, minPlayers: 1 },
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

	test("spends only the synced Spell Shard balance and records the weapon lane", async () => {
		const steamId = defaultPayload.steamId;
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId: "merc-1" },
		]);
		database.seed("renown_server_progress", [
			{
				serverId: "missions-01",
				steamId,
				syncedAt: new Date(),
				xp: { spellShards: 96 },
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
		const purchase = await postJson("/api/renown/spell-shop/purchase", {
			itemId: "spell-fireball",
			slot: "primary",
		});
		expect(purchase.status).toBe(202);
		expect(await purchase.json()).toMatchObject({
			itemId: "spell-fireball",
			slot: "primary",
			spellShards: 56,
		});
		expect(database.documents("renown_spell_loadouts")[0]).toMatchObject({
			_id: steamId,
			ownedSpellItems: ["spell-fireball"],
			spellShards: 56,
			weaponSpells: { primary: "spell: fireball" },
		});
		const playerConfig = await request(
			`/api/renown/player-config?serverId=teufort-01&steamId=${steamId}`,
			{ headers: { authorization: `Bearer ${syncToken}` } }
		);
		expect(playerConfig.status).toBe(200);
		expect(await playerConfig.json()).toMatchObject({
			ownedSpellItems: ["spell-fireball"],
			spellShards: 56,
			weaponSpells: { primary: "spell: fireball" },
		});
		const profile = await request("/api/renown/profile");
		expect(profile.status).toBe(200);
		expect(await profile.json()).toMatchObject({
			ownedSpellItems: ["spell-fireball"],
			spellShards: 56,
		});

		const duplicate = await postJson("/api/renown/spell-shop/purchase", {
			itemId: "spell-fireball",
			slot: "secondary",
		});
		expect(duplicate.status).toBe(409);
	});
});
