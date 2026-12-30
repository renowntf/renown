import { describe, expect, test } from "bun:test";
import {
	COSMETIC_CATALOG,
	type CosmeticItem,
	cosmeticItem,
	MVM_MISSION_CONTRACTS,
	MVM_MISSIONS,
	unsoldBackgroundKeys,
} from "@renown/game-data";

import {
	clock,
	database,
	EMAIL_ONLY,
	equip,
	json,
	type MeAnswer,
	merc,
	NOTHING_WORN,
	other,
	player,
	seedWallet,
	signIn,
	siteWrite,
	useCosmeticsRoutes,
	wallet,
} from "./cosmetics-routes-harness";

useCosmeticsRoutes();

// The lobby and loading backgrounds: bought with bars, equipped per slot on
// the account, and the ones that are never sold. Example data only.

const TWO_FORT = "lobby-menu-2fort";
const SNOWFALL = "loading-menu-smissmas-snowfall";
const DECOY = MVM_MISSIONS.filter((mission) => mission.mapId === "mvm_decoy");

async function buy(itemId: string) {
	return await json<MeAnswer & { error?: string }>(
		"/api/renown/cosmetics/buy",
		siteWrite("POST", { itemId })
	);
}

async function me() {
	return (await json<MeAnswer>("/api/renown/cosmetics/me")).data;
}

function priceOf(itemId: string): number {
	const source = cosmeticItem(itemId)?.source;
	return source?.kind === "bars" ? source.bars : 0;
}

/** A finished run of a mission, as the game server's syncs leave it. */
async function finishRun(missionId: string, completed = true) {
	await database.collection("renown_run_sessions").insertOne({
		_id: `example-run-${missionId}-${completed}`,
		completed,
		missionId,
		steamId: merc.steamId,
		updatedAt: new Date(clock),
	});
}

describe("buying a background", () => {
	test("the catalog lists every background on sale with its price in bars", async () => {
		const answer = await json<{ items: CosmeticItem[] }>(
			"/api/renown/cosmetics"
		);
		const listed = answer.data.items.filter(
			(item) => item.kind === "lobby" || item.kind === "loading"
		);
		expect(listed.map((item) => item.id)).toEqual(
			COSMETIC_CATALOG.filter(
				(item) => item.kind === "lobby" || item.kind === "loading"
			).map((item) => item.id)
		);
		for (const item of listed) {
			expect(item.source.kind).toBe("bars");
		}
	});

	test("bars buy one once; a second buy takes nothing", async () => {
		const price = priceOf(TWO_FORT);
		expect(price).toBeGreaterThan(0);
		await seedWallet(merc.steamId, [], { bars: price * 3 });
		signIn(merc);
		const bought = await buy(TWO_FORT);
		expect(bought.status).toBe(200);
		expect(bought.data.bars).toBe(price * 2);
		expect(bought.data.owned).toContain(TWO_FORT);

		const again = await buy(TWO_FORT);
		expect(again.status).toBe(409);
		expect(again.data.error).toBe("Already in your backpack");
		expect(wallet()?.bars).toBe(price * 2);
		expect(wallet()?.owned).toEqual([TWO_FORT]);
	});

	test("two buys at the same moment are paid once", async () => {
		const price = priceOf(SNOWFALL);
		await seedWallet(merc.steamId, [], { bars: price * 2 });
		signIn(merc);
		const answers = await Promise.all([buy(SNOWFALL), buy(SNOWFALL)]);
		expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409]);
		expect(wallet()?.bars).toBe(price);
		expect(wallet()?.owned).toEqual([SNOWFALL]);
	});

	test("too few bars buy nothing", async () => {
		await seedWallet(merc.steamId, [], { bars: priceOf(TWO_FORT) - 1 });
		signIn(merc);
		const refused = await buy(TWO_FORT);
		expect(refused.status).toBe(409);
		expect(refused.data.error).toBe("Not enough Australium bars");
		expect(wallet()?.owned).toEqual([]);
	});

	test("a standard one, a map view and the live 3D map are never sold", async () => {
		await seedWallet(merc.steamId, [], { bars: 9000 });
		signIn(merc);
		for (const key of [
			...unsoldBackgroundKeys("lobby"),
			...unsoldBackgroundKeys("loading"),
			"lobby-mission-site",
			"loading-main-menu",
		]) {
			expect((await buy(key)).status).toBe(404);
		}
		expect(wallet()?.bars).toBe(9000);
	});
});

describe("equipping a background", () => {
	test("each slot keeps its own on the account, for every device", async () => {
		await seedWallet(merc.steamId, [TWO_FORT, SNOWFALL]);
		signIn(merc);
		expect((await equip("lobby", TWO_FORT)).status).toBe(200);
		expect((await equip("loading", SNOWFALL)).status).toBe(200);
		const both = { loading: SNOWFALL, lobby: TWO_FORT };
		expect((await me()).equipped).toEqual(both);
		expect(wallet()?.equipped).toMatchObject(both);
		// The same choice again changes nothing.
		expect((await equip("lobby", TWO_FORT)).data.equipped).toEqual(both);

		const emptied = await equip("lobby", null);
		expect(emptied.status).toBe(200);
		expect(emptied.data.equipped).toEqual({ loading: SNOWFALL });
	});

	test("one not owned, or in the other slot, is refused", async () => {
		await seedWallet(merc.steamId, [TWO_FORT]);
		await seedWallet(other.steamId, [SNOWFALL]);
		signIn(merc);
		const refused = await equip("loading", SNOWFALL);
		expect(refused.status).toBe(403);
		expect(refused.data.error).toBe("Not in your backpack");
		expect((await equip("loading", TWO_FORT)).status).toBe(400);
		expect((await equip("banner", TWO_FORT)).status).toBe(400);
		expect((await me()).equipped).toEqual({});
	});

	test("a wallet that names one it does not own shows none", async () => {
		await seedWallet(merc.steamId, [], { equipped: { lobby: TWO_FORT } });
		signIn(merc);
		expect((await me()).equipped).toEqual({});
	});

	test("standard issue needs nothing; the live 3D map is no item", async () => {
		signIn(merc);
		const standard = await equip("lobby", "lobby-menu-mvm");
		expect(standard.status).toBe(200);
		expect(standard.data.equipped).toEqual({ lobby: "lobby-menu-mvm" });
		expect(standard.data.owned).not.toContain("lobby-menu-mvm");
		expect((await equip("lobby", "lobby-mission-site")).status).toBe(404);
		expect((await equip("loading", "lobby-menu-mvm")).status).toBe(404);
	});

	test("the game server is told nothing to put on for a background", async () => {
		await seedWallet(merc.steamId, [TWO_FORT], {
			equipped: { lobby: TWO_FORT },
		});
		expect(await player()).toEqual({
			...NOTHING_WORN,
			equipped: { lobby: TWO_FORT },
			steamId: merc.steamId,
		});
	});
});

describe("map views", () => {
	test("unlock with different cleared missions on their map, never before", async () => {
		const [first, second] = DECOY;
		signIn(merc);
		// A run that was not finished is no clear.
		await finishRun(first?.popfile ?? "", false);
		const locked = await equip("lobby", "lobby-decoy");
		expect(locked.status).toBe(403);
		expect(locked.data.error).toBe("Clear more missions on that map first");

		await finishRun(first?.popfile ?? "");
		expect((await equip("lobby", "lobby-decoy")).status).toBe(200);
		expect((await equip("lobby", "lobby-decoy-2")).status).toBe(403);
		expect((await equip("lobby", "lobby-bigrock")).status).toBe(403);
		expect((await me()).equipped).toEqual({ lobby: "lobby-decoy" });

		await finishRun(second?.popfile ?? "");
		expect((await equip("lobby", "lobby-decoy-2")).status).toBe(200);
	});

	test("a completed clear contract counts, the same mission once", async () => {
		const mission = DECOY[0]?.popfile ?? "";
		const contract = MVM_MISSION_CONTRACTS.find(
			(entry) =>
				entry.mission === mission && entry.statKey === "missionsCompleted"
		);
		expect(contract).toBeDefined();
		await database.collection("renown_server_progress").insertOne({
			_id: `teufort-01:${merc.steamId}`,
			contracts: [{ completed: true, id: contract?.id }],
			serverId: "teufort-01",
			steamId: merc.steamId,
			updatedAt: new Date(clock),
		});
		await finishRun(mission);
		signIn(merc);
		expect((await equip("lobby", "lobby-decoy")).status).toBe(200);
		expect((await equip("lobby", "lobby-decoy-2")).status).toBe(403);
	});
});

describe("who may change a background", () => {
	test("signed out 401, no Steam account 409, and nothing changes", async () => {
		await seedWallet(merc.steamId, [TWO_FORT], { bars: 9000 });
		expect((await buy(SNOWFALL)).status).toBe(401);
		expect((await equip("lobby", TWO_FORT)).status).toBe(401);
		signIn(EMAIL_ONLY);
		expect((await buy(SNOWFALL)).status).toBe(409);
		expect((await equip("lobby", TWO_FORT)).status).toBe(409);
		expect(wallet()?.bars).toBe(9000);
		expect(wallet()?.equipped).toEqual({});
	});
});
