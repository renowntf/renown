import { describe, expect, test } from "bun:test";
import { COSMETIC_CATALOG, type CosmeticItem } from "@renown/game-data";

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
	useCosmeticsRoutes,
	wallet,
} from "./cosmetics-routes-harness";

useCosmeticsRoutes();

// A title from the Titles shelf (#282): bought with bars, worn in the title
// slot, and in the answer the game server reads for the text over the head.

const titles = COSMETIC_CATALOG.filter((item) => item.kind === "title");
const sold = titles.find((item) => item.source.kind === "bars") as CosmeticItem;
const price = sold.source.kind === "bars" ? sold.source.bars : 0;
const earned = titles.find(
	(item) => item.source.kind === "earned"
) as CosmeticItem;

async function ownedNow(): Promise<string[]> {
	const answer = await json<MeAnswer>("/api/renown/cosmetics/me");
	expect(answer.status).toBe(200);
	return answer.data.owned;
}

async function buy(itemId: string) {
	return await json<MeAnswer>(
		"/api/renown/cosmetics/buy",
		siteWrite("POST", { itemId })
	);
}

describe("buying a title", () => {
	test("it costs its bars, is worn, and the game server is told", async () => {
		await seedWallet(merc.steamId, [], { bars: price + 5 });
		signIn(merc);
		const bought = await buy(sold.id);
		expect(bought.status).toBe(200);
		expect(bought.data.bars).toBe(5);
		expect(bought.data.owned).toContain(sold.id);

		expect((await equip("title", sold.id)).status).toBe(200);
		expect((await player()).equipped.title).toBe(sold.id);

		expect((await equip("title", null)).status).toBe(200);
		expect((await player()).equipped.title).toBeUndefined();
	});

	test("one bar short buys nothing", async () => {
		await seedWallet(merc.steamId, [], { bars: price - 1 });
		signIn(merc);
		expect((await buy(sold.id)).status).toBe(409);
		expect(wallet()?.bars).toBe(price - 1);
		expect(wallet()?.owned).not.toContain(sold.id);
	});

	test("a title that is not owned cannot be worn", async () => {
		await seedWallet(merc.steamId, [], { bars: price });
		signIn(merc);
		expect((await equip("title", sold.id)).status).toBe(403);
		expect((await player()).equipped.title).toBeUndefined();
	});

	test("an earned title is not for sale at any price", async () => {
		await seedWallet(merc.steamId, [], { bars: 9000 });
		signIn(merc);
		expect((await buy(earned.id)).status).toBe(403);
		expect(wallet()?.bars).toBe(9000);
	});
});

describe("a title a career stat earns", () => {
	const specialist = titles.find(
		(item) => item.name === "Extraction Specialist"
	) as CosmeticItem;

	const extracted = (serverId: string, extractions: number) => ({
		serverId,
		stats: { extractions },
		steamId: merc.steamId,
		syncedAt: new Date(clock),
	});

	test("every game server's count adds up to it", async () => {
		await seedWallet(merc.steamId, []);
		signIn(merc);
		const played = [extracted("teufort-01", 4), extracted("expeditions-01", 5)];
		database.seed("renown_server_progress", played);
		expect(await ownedNow()).not.toContain(specialist.id);
		database.seed("renown_server_progress", [
			...played,
			extracted("dustbowl-01", 1),
		]);
		expect(await ownedNow()).toContain(specialist.id);
	});
});
