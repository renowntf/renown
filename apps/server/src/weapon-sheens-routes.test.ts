import { describe, expect, test } from "bun:test";
import { SHEEN_KILLSTREAK_TIER } from "@renown/game-data";

import {
	clock,
	database,
	equip,
	json,
	type MeAnswer,
	merc,
	other,
	player,
	request,
	seedWallet,
	sheenOn,
	signIn,
	useCosmeticsRoutes,
	wallet,
} from "./cosmetics-routes-harness";

useCosmeticsRoutes();

// A sheen on one weapon: only an owned sheen, only on a weapon the merc has,
// saved in the wallet and told to the game server. Example data only.

const GREEN = "sheen-mean-green";
const ROD = "sheen-hot-rod";

/** TF2 last showed the merc's Soldier with a Black Box. */
function seedLoadout(from: "game" | "steam"): void {
	const items = [{ defindex: 228, position: "primary", quality: 6 }];
	const at = new Date(clock);
	database.seed("renown_tf_loadouts", [
		from === "game"
			? { _id: merc.steamId, game: { soldier: { at, items } } }
			: {
					_id: merc.steamId,
					steam: { classes: { soldier: items }, private: false, readAt: at },
				},
	]);
}

describe("a sheen on one weapon", () => {
	test("is saved, answered and told to the game; null takes it off", async () => {
		await seedWallet(merc.steamId, [GREEN]);
		signIn(merc);
		expect(
			(await json<MeAnswer>("/api/renown/cosmetics/me")).data.weaponSheens
		).toEqual({});

		const on = await sheenOn("scattergun", GREEN);
		expect(on.status).toBe(200);
		expect(on.data.weaponSheens).toEqual({ scattergun: GREEN });
		const { weapons } = await player();
		// The sheen slot is empty, so no other weapon wears one.
		expect(weapons.sheen).toBeUndefined();
		expect(weapons.sheens).toHaveLength(1);
		expect(weapons.sheens?.[0]).toMatchObject({
			killstreak: SHEEN_KILLSTREAK_TIER,
			sheen: 4,
		});
		expect(weapons.sheens?.[0]?.items).toEqual(
			expect.arrayContaining([13, 200])
		);

		const off = await sheenOn("scattergun", null);
		expect(off.status).toBe(200);
		expect(off.data.weaponSheens).toEqual({});
		expect((await player()).weapons).toEqual({ australium: [] });
	});

	test("the same pick twice is the same as once, and costs nothing", async () => {
		await seedWallet(merc.steamId, [GREEN], { bars: 5 });
		signIn(merc);
		const first = await sheenOn("knife", GREEN);
		const second = await sheenOn("knife", GREEN);
		expect(second.data).toEqual(first.data);
		expect(second.data.bars).toBe(5);
		expect(wallet()?.weaponSheens).toEqual({ knife: GREEN });
		expect((await sheenOn("knife", null)).status).toBe(200);
		expect((await sheenOn("knife", null)).status).toBe(200);
	});

	test("one weapon's sheen stands next to the sheen on all of them", async () => {
		await seedWallet(merc.steamId, [GREEN, ROD]);
		signIn(merc);
		await equip("sheen", ROD);
		await sheenOn("scattergun", GREEN);
		await sheenOn("knife", ROD);
		const { weapons } = await player();
		expect(weapons.sheen).toBe(7);
		expect(weapons.sheens?.map((entry) => entry.sheen)).toEqual([7, 4]);
	});

	test("a sheen that is not owned is refused and changes nothing", async () => {
		await seedWallet(merc.steamId, [GREEN]);
		signIn(merc);
		await sheenOn("scattergun", GREEN);
		const refused = await sheenOn("scattergun", ROD);
		expect(refused.status).toBe(403);
		expect(wallet()?.weaponSheens).toEqual({ scattergun: GREEN });
		// Another merc's sheen is theirs alone.
		signIn(other);
		expect((await sheenOn("scattergun", GREEN)).status).toBe(403);
		expect(wallet(other.steamId)?.weaponSheens).toBeUndefined();
	});

	test("a stored sheen that is no longer owned shows nowhere", async () => {
		await seedWallet(merc.steamId, [], {
			weaponSheens: { scattergun: GREEN },
		});
		signIn(merc);
		expect(
			(await json<MeAnswer>("/api/renown/cosmetics/me")).data.weaponSheens
		).toEqual({});
		expect((await player()).weapons).toEqual({ australium: [] });
	});
});

describe("the weapon", () => {
	test("must be one the merc has: stock, or seen in TF2", async () => {
		await seedWallet(merc.steamId, [GREEN]);
		signIn(merc);
		const refused = await sheenOn("black-box", GREEN);
		expect(refused.status).toBe(409);
		expect(refused.data.error).toContain("Equip that weapon in TF2 first");
		expect(wallet()?.weaponSheens).toBeUndefined();

		seedLoadout("steam");
		expect((await sheenOn("black-box", GREEN)).status).toBe(200);
	});

	test("a game server's report counts for a private backpack", async () => {
		await seedWallet(merc.steamId, [GREEN]);
		seedLoadout("game");
		signIn(merc);
		expect((await sheenOn("black-box", GREEN)).status).toBe(200);
		expect(wallet()?.weaponSheens).toEqual({ "black-box": GREEN });
	});

	test("unknown weapons, other items and weapons with no kit are refused", async () => {
		await seedWallet(merc.steamId, [GREEN, "australium-knife"]);
		signIn(merc);
		expect((await sheenOn("no-such-weapon", GREEN)).status).toBe(404);
		expect((await sheenOn("scattergun", "australium-knife")).status).toBe(404);
		expect((await sheenOn("scattergun", "nothing")).status).toBe(404);
		expect((await sheenOn("gunboats", GREEN)).status).toBe(409);
		expect(wallet()?.weaponSheens).toBeUndefined();
	});
});

test("only the signed-in merc, from Renown's own pages", async () => {
	await seedWallet(merc.steamId, [GREEN]);
	expect((await sheenOn("scattergun", GREEN)).status).toBe(401);
	signIn(merc);
	const elsewhere = await request("/api/renown/cosmetics/weapon-sheen", {
		body: JSON.stringify({ itemId: GREEN, weapon: "scattergun" }),
		headers: {
			"content-type": "application/json",
			origin: "https://example.com",
		},
		method: "PUT",
	});
	expect(elsewhere.status).toBe(403);
	expect(wallet()?.weaponSheens).toBeUndefined();
});
