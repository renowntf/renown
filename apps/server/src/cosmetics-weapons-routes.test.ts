import { describe, expect, test } from "bun:test";
import {
	AUSTRALIUM_PRICE_SCRAP,
	AUSTRALIUM_WEAPONS,
	australiumItemId,
	battlePassXpForLevel,
	type CosmeticItem,
	cosmeticItem,
	DEFAULT_SEASON,
	passForSeason,
	resolveSeason,
	SHEEN_KILLSTREAK_TIER,
	weaponRankKey,
} from "@renown/game-data";

import {
	clock,
	database,
	equip,
	json,
	type MeAnswer,
	merc,
	player,
	seedWallet,
	signIn,
	siteWrite,
	sync,
	useCosmeticsRoutes,
	wallet,
} from "./cosmetics-routes-harness";

useCosmeticsRoutes();

// Killstreak sheens and Australium weapons: on the shelf for metal, paid by
// play too, and told to the game server. Example data only.

const SHEEN = "sheen-mean-green";
const GOLD = australiumItemId("scattergun");

async function buy(itemId: string) {
	return await json<MeAnswer & { error?: string }>(
		"/api/renown/cosmetics/buy",
		siteWrite("POST", { itemId })
	);
}

function priceOf(itemId: string): number {
	const source = cosmeticItem(itemId)?.source;
	return source?.kind === "metal" ? source.scrap : 0;
}

describe("Killstreak sheens", () => {
	test("metal buys one, it is worn in the sheen slot and told to the game", async () => {
		await seedWallet(merc.steamId, [], { metalScrap: priceOf(SHEEN) });
		signIn(merc);
		const bought = await buy(SHEEN);
		expect(bought.status).toBe(200);
		expect(bought.data.owned).toContain(SHEEN);
		expect(bought.data.metalScrap).toBe(0);
		expect((await player()).weapons).toEqual({ australium: [] });

		const worn = await equip("sheen", SHEEN);
		expect(worn.status).toBe(200);
		expect(worn.data.equipped.sheen).toBe(SHEEN);
		expect((await player()).weapons).toEqual({
			australium: [],
			killstreak: SHEEN_KILLSTREAK_TIER,
			sheen: 4,
		});

		expect((await equip("sheen", null)).status).toBe(200);
		expect((await player()).weapons).toEqual({ australium: [] });
	});

	test("not enough metal buys nothing; a sheen not owned is not worn", async () => {
		await seedWallet(merc.steamId, [], {
			equipped: { sheen: SHEEN },
			metalScrap: priceOf(SHEEN) - 1,
		});
		signIn(merc);
		const refused = await buy(SHEEN);
		expect(refused.status).toBe(409);
		expect(refused.data.error).toBe("Not enough metal");
		expect((await equip("sheen", SHEEN)).status).toBe(403);
		expect((await player()).weapons).toEqual({ australium: [] });
	});

	test("the season pass pays the same sheen the shelf sells", async () => {
		const pass = passForSeason(
			resolveSeason({ ...DEFAULT_SEASON, mode: "automated" }, new Date(clock))
		);
		const reward = pass.rewards.find((entry) => entry.kind === "sheen");
		expect(reward).toBeDefined();
		const item = cosmeticItem(reward?.cosmeticId);
		expect(item?.kind).toBe("sheen");
		expect(reward?.track).toBe("free");

		await sync([], battlePassXpForLevel(reward?.level ?? 0));
		signIn(merc);
		const claimed = await json(
			"/api/renown/season-pass/claim",
			siteWrite("POST", { rewardId: reward?.id })
		);
		expect(claimed.status).toBe(200);
		expect(wallet()?.owned).toContain(item?.id ?? "");
		// Already owned, so the shelf sells it no second time.
		expect((await buy(item?.id ?? "")).status).toBe(409);
		expect((await equip("sheen", item?.id ?? "")).status).toBe(200);
		expect((await player()).weapons.sheen).toBe(item?.sheen);
	});
});

describe("Australium weapons", () => {
	test("metal buys one and the game is told its gold item, with no slot to wear", async () => {
		await seedWallet(merc.steamId, [], {
			metalScrap: AUSTRALIUM_PRICE_SCRAP + 5,
		});
		signIn(merc);
		const bought = await buy(GOLD);
		expect(bought.status).toBe(200);
		expect(bought.data.owned).toContain(GOLD);
		expect(bought.data.metalScrap).toBe(5);
		expect((await equip("australium", GOLD)).status).toBe(400);
		expect((await player()).weapons).toEqual({ australium: [200] });
		expect((await buy(GOLD)).status).toBe(409);
	});

	test("mastering the weapon pays it without metal", async () => {
		await database.collection("renown_weapon_mastery").insertOne({
			_id: merc.steamId,
			counts: {},
			createdAt: new Date(clock),
			paid: [weaponRankKey("scattergun", 4), weaponRankKey("ambassador", 5)],
			steamId: merc.steamId,
			updatedAt: new Date(clock),
		});
		signIn(merc);
		const me = await json<MeAnswer>("/api/renown/cosmetics/me");
		expect(me.status).toBe(200);
		expect(me.data.owned).toContain(australiumItemId("ambassador"));
		// Rank IV is not Mastered.
		expect(me.data.owned).not.toContain(GOLD);
		expect(me.data.metalScrap).toBe(0);
		expect((await player()).weapons).toEqual({ australium: [61] });
	});

	test("every owned one is told to the game, sorted, whatever is equipped", async () => {
		await seedWallet(
			merc.steamId,
			[
				australiumItemId("tomislav"),
				australiumItemId("knife"),
				"paint-pink-as-hell",
			],
			{ equipped: { paint: "paint-pink-as-hell" } }
		);
		expect((await player()).weapons).toEqual({ australium: [194, 424] });
	});

	test("the catalog lists all nineteen with a metal price and a way to earn them", async () => {
		const answer = await json<{ items: CosmeticItem[] }>(
			"/api/renown/cosmetics"
		);
		const gold = answer.data.items.filter((item) => item.kind === "australium");
		expect(gold).toHaveLength(AUSTRALIUM_WEAPONS.length);
		for (const item of gold) {
			expect(item.source).toEqual({
				kind: "metal",
				scrap: AUSTRALIUM_PRICE_SCRAP,
			});
			expect(item.alsoEarned?.rule.type).toBe("weaponMastery");
		}
	});
});
