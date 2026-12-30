import { expect, test } from "bun:test";
import { COSMETIC_CATALOG, silentNoisemaker } from "@renown/game-data";

import {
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

// renown#672: a Noise Maker without a sound is not sold, also not to an old
// tab or a cart kept from before. Who has one keeps it. Example data only.

const SILENT = COSMETIC_CATALOG.filter(
	(item) => item.source.kind === "bars" && silentNoisemaker(item)
);

test("no silent Noise Maker can be bought, and no bars leave", async () => {
	expect(SILENT.length).toBeGreaterThan(0);
	await seedWallet(merc.steamId, [], { bars: 9000 });
	signIn(merc);
	for (const { id } of SILENT) {
		const bought = await json(
			"/api/renown/cosmetics/buy",
			siteWrite("POST", { itemId: id })
		);
		expect([id, bought.status]).toEqual([id, 409]);
		expect(bought.data.error).toContain("not for sale");
	}
	expect(wallet()?.bars).toBe(9000);
	expect(wallet()?.owned).toEqual([]);
	expect(database.documents("renown_bar_ledger")).toEqual([]);
});

test("a merc keeps the one they have, sees it and wears it", async () => {
	const id = SILENT[0]?.id ?? "";
	await seedWallet(merc.steamId, [id], { bars: 20 });
	signIn(merc);
	const me = await json<MeAnswer>("/api/renown/cosmetics/me");
	expect(me.data.owned).toContain(id);
	expect((await equip("noisemaker", id)).status).toBe(200);
	expect((await player()).equipped.noisemaker).toBe(id);
	expect(wallet()?.bars).toBe(20);
});
