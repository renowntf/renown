import { describe, expect, test } from "bun:test";
import {
	battlePassXpForLevel,
	COSMETIC_CATALOG,
	DEFAULT_SEASON,
	passForSeason,
	resolveSeason,
	SANTA_HAT,
	SMISSMAS_CONTRACTS,
	TF2_HATS,
	TF2_ITEM_QUALITIES,
} from "@renown/game-data";

import { TF2_UNUSUAL_PARTICLES } from "./cosmetics-in-game";
import {
	clock,
	EMAIL_ONLY,
	equip,
	json,
	type MeAnswer,
	merc,
	NOTHING_WORN,
	player,
	players,
	request,
	SEASON_2_START,
	seedWallet,
	signIn,
	siteWrite,
	sync,
	useCosmeticsRoutes,
	wallet,
} from "./cosmetics-routes-harness";

useCosmeticsRoutes();

const ANY_PLUS = /plus/i;

// Santa Hat 2026: a season reward (pass level 10 of the Smissmas pass, or
// the "Stocking stuffers" contract), never sold, and worn in game.

const SANTA_IN_GAME = {
	classes: [],
	defindex: 666,
	model: "models/player/items/all_class/xms_santa_hat_%s.mdl",
	quality: TF2_ITEM_QUALITIES.genuine,
};

function passAt(at: number) {
	return passForSeason(
		resolveSeason({ ...DEFAULT_SEASON, mode: "automated" }, new Date(at))
	);
}

async function claim(rewardId: string | undefined) {
	return await json(
		"/api/renown/season-pass/claim",
		siteWrite("POST", { rewardId })
	);
}

function hatCount(): number {
	return (wallet()?.owned ?? []).filter((id) => id === SANTA_HAT.id).length;
}

describe("Santa Hat 2026 is a season reward", () => {
	test("the December pass has it at level 10; the next season's does not", () => {
		const hat = passAt(clock).rewards.find(
			(reward) => reward.cosmeticId === SANTA_HAT.id
		);
		// The launch season (Season 1) runs through Smissmas.
		expect(passAt(clock).seasonId).toBe("season-1");
		expect(passAt(clock).theme).toBe("smissmas");
		expect(hat).toMatchObject({
			kind: "hat",
			level: 10,
			season: "season-1",
			track: "free",
		});
		expect(
			passAt(SEASON_2_START).rewards.some(
				(reward) => reward.cosmeticId === SANTA_HAT.id
			)
		).toBe(false);
	});

	test("level 10 pays it through the pass, once, and it is worn in game", async () => {
		const hat = passAt(clock).rewards.find(
			(reward) => reward.cosmeticId === SANTA_HAT.id
		);
		await sync([], battlePassXpForLevel(SANTA_HAT.passLevel));
		signIn(merc);
		expect((await claim(hat?.id)).status).toBe(200);
		expect((await claim(hat?.id)).status).toBe(200);
		expect(hatCount()).toBe(1);

		const me = await json<MeAnswer>("/api/renown/cosmetics/me");
		expect(me.status).toBe(200);
		expect(me.data.owned).toContain(SANTA_HAT.id);

		const worn = await equip("hat", SANTA_HAT.id);
		expect(worn.status).toBe(200);
		expect(worn.data.equipped.hat).toBe(SANTA_HAT.id);
		expect(await player()).toEqual({
			...NOTHING_WORN,
			equipped: { hat: SANTA_HAT.id },
			inGame: [SANTA_IN_GAME],
			steamId: merc.steamId,
		});
	});

	test("below level 10 it is not paid and cannot be worn", async () => {
		const hat = passAt(clock).rewards.find(
			(reward) => reward.cosmeticId === SANTA_HAT.id
		);
		await sync([], battlePassXpForLevel(SANTA_HAT.passLevel - 1));
		signIn(merc);
		expect((await claim(hat?.id)).status).toBe(409);
		expect(hatCount()).toBe(0);
		expect((await equip("hat", SANTA_HAT.id)).status).toBe(403);
		expect((await player()).inGame).toEqual([]);
	});

	test("the Stocking stuffers contract pays it, once, and it is worn in game", async () => {
		const contract = SMISSMAS_CONTRACTS.find(
			(row) => row.id === "smissmas-stocking-stuffers"
		);
		expect(contract).toBeDefined();
		const done = [
			{
				completed: true,
				id: contract?.id ?? "",
				progress: contract?.goal ?? 1,
			},
		];
		await sync(done);
		await sync(done);
		expect(hatCount()).toBe(1);

		signIn(merc);
		expect((await equip("hat", SANTA_HAT.id)).status).toBe(200);
		expect((await player()).inGame).toEqual([SANTA_IN_GAME]);
		// The pass at level 10 later pays nothing more.
		const hat = passAt(clock).rewards.find(
			(reward) => reward.cosmeticId === SANTA_HAT.id
		);
		await sync([], battlePassXpForLevel(SANTA_HAT.passLevel));
		expect((await claim(hat?.id)).status).toBe(200);
		expect(hatCount()).toBe(1);
	});

	test("it is never sold, whatever the bars", async () => {
		await seedWallet(merc.steamId, [], { bars: 9_000 });
		signIn(merc);
		const bought = await json(
			"/api/renown/cosmetics/buy",
			siteWrite("POST", { itemId: SANTA_HAT.id })
		);
		expect(bought.status).toBe(403);
		expect(bought.data.error).toBe("Earned in play, never sold");
		expect(wallet()?.bars).toBe(9_000);
		expect(hatCount()).toBe(0);
		const item = COSMETIC_CATALOG.find((entry) => entry.id === SANTA_HAT.id);
		expect(item?.source.kind).toBe("earned");
	});
});

describe("What the game server is told", () => {
	test("only items the merc owns reach the game", async () => {
		await seedWallet(merc.steamId, [], {
			equipped: { hat: SANTA_HAT.id, unusual: "unusual-burning-flames" },
		});
		expect(await player()).toEqual({ ...NOTHING_WORN, steamId: merc.steamId });
	});

	test("paint and the unusual effect go on a paintable hat", async () => {
		await seedWallet(
			merc.steamId,
			[SANTA_HAT.id, "paint-team-spirit", "unusual-burning-flames"],
			{
				equipped: {
					hat: SANTA_HAT.id,
					paint: "paint-team-spirit",
					unusual: "unusual-burning-flames",
				},
			}
		);
		expect((await player()).inGame).toEqual([
			{ ...SANTA_IN_GAME, effect: 13, paint: [0xb8383b, 0x5885a2] },
		]);
	});

	test("a hat TF2 does not paint keeps its colour; a class hat names its class", async () => {
		await seedWallet(merc.steamId, ["hat-team-captain", "paint-pink-as-hell"], {
			equipped: { hat: "hat-team-captain", paint: "paint-pink-as-hell" },
		});
		expect((await player()).inGame).toEqual([
			{
				classes: [],
				defindex: 378,
				model: "models/player/items/%s/%s_officer.mdl",
				quality: TF2_ITEM_QUALITIES.unique,
			},
		]);
		await seedWallet(merc.steamId, ["hat-bonk-helm", "paint-pink-as-hell"], {
			equipped: { hat: "hat-bonk-helm", paint: "paint-pink-as-hell" },
		});
		const [bonk] = (await player()).inGame;
		expect(bonk).toMatchObject({
			classes: ["scout"],
			defindex: 106,
			paint: [0xff69b4, 0xff69b4],
		});
	});

	test("no hat, no wearable; a title and paint alone stay in chat", async () => {
		await seedWallet(merc.steamId, ["paint-pink-as-hell"], {
			equipped: { paint: "paint-pink-as-hell" },
		});
		expect((await player()).inGame).toEqual([]);
	});

	test("an unequipped hat leaves the game answer", async () => {
		await seedWallet(merc.steamId, [SANTA_HAT.id], {
			equipped: { hat: SANTA_HAT.id },
		});
		signIn(merc);
		expect((await equip("hat", null)).status).toBe(200);
		expect(await player()).toEqual({ ...NOTHING_WORN, steamId: merc.steamId });
	});

	test("every catalog hat is a TF2 hat and every unusual a TF2 particle", () => {
		const hats = COSMETIC_CATALOG.filter((item) => item.kind === "hat");
		expect(hats.length).toBeGreaterThan(30);
		for (const item of hats) {
			expect({ id: item.id, mapped: TF2_HATS[item.id] !== undefined }).toEqual({
				id: item.id,
				mapped: true,
			});
		}
		expect(TF2_HATS[SANTA_HAT.id]?.defindex).toBe(SANTA_HAT.defindex);
		for (const item of COSMETIC_CATALOG.filter(
			(entry) => entry.kind === "unusual"
		)) {
			expect({
				name: item.name,
				particle: TF2_UNUSUAL_PARTICLES[item.name] ?? 0,
			}).not.toEqual({
				name: item.name,
				particle: 0,
			});
		}
	});

	test("a merc with no wallet wears nothing; a bad Steam id is 404", async () => {
		expect(await player("76561198000055999")).toEqual({
			...NOTHING_WORN,
			steamId: "76561198000055999",
		});
		expect(
			(await request("/api/renown/cosmetics/player/not-a-steam-id")).status
		).toBe(404);
	});
});

describe("A pose and its animated upgrade", () => {
	test("others see it move once the upgrade is owned; your own answer keeps the pose", async () => {
		signIn(merc);
		await seedWallet(merc.steamId, ["pose-schadenfreude"]);
		await equip("pose", "pose-schadenfreude");
		expect((await player()).equipped.pose).toBe("pose-schadenfreude");

		await seedWallet(
			merc.steamId,
			["pose-schadenfreude", "pose-schadenfreude-animated"],
			{ equipped: { pose: "pose-schadenfreude" } }
		);
		expect((await player()).equipped.pose).toBe("pose-schadenfreude-animated");
		expect((await players([merc.steamId]))[merc.steamId]?.pose).toBe(
			"pose-schadenfreude-animated"
		);
		const me = await json<MeAnswer>("/api/renown/cosmetics/me");
		expect(me.data.equipped.pose).toBe("pose-schadenfreude");
	});

	test("the upgrade has no slot and needs its pose", async () => {
		signIn(merc);
		await seedWallet(merc.steamId, ["pose-victory-animated"], { bars: 100 });
		expect((await equip("pose", "pose-victory-animated")).status).not.toBe(200);
		const bought = await json(
			"/api/renown/cosmetics/buy",
			siteWrite("POST", { itemId: "pose-schadenfreude-animated" })
		);
		expect(bought.status).toBe(409);
	});
});

describe("The merc as a profile picture", () => {
	test("any of the nine, free, and everyone sees it", async () => {
		signIn(merc);
		const worn = await equip("avatar", "avatar-heavy");
		expect(worn.status).toBe(200);
		expect(worn.data.equipped.avatar).toBe("avatar-heavy");
		expect(await player()).toEqual({
			...NOTHING_WORN,
			equipped: { avatar: "avatar-heavy" },
			steamId: merc.steamId,
		});
		expect((await players([merc.steamId]))[merc.steamId]?.avatar).toBe(
			"avatar-heavy"
		);
		// A second click changes nothing; another merc takes the place.
		expect((await equip("avatar", "avatar-heavy")).status).toBe(200);
		const other = await equip("avatar", "avatar-spy");
		expect(other.data.equipped).toEqual({ avatar: "avatar-spy" });
	});

	test("taking it off brings the Steam picture back", async () => {
		signIn(merc);
		await equip("avatar", "avatar-medic");
		expect((await equip("avatar", null)).status).toBe(200);
		expect(await player()).toEqual({ ...NOTHING_WORN, steamId: merc.steamId });
	});

	test("only a merc fits, and only for who is signed in", async () => {
		expect((await equip("avatar", "avatar-scout")).status).toBe(401);
		signIn(merc);
		await seedWallet(merc.steamId, ["hat-bonk-helm"]);
		for (const id of ["hat-bonk-helm", "avatar-saxton"]) {
			expect((await equip("avatar", id)).status).toBeGreaterThanOrEqual(400);
		}
		expect((await player()).equipped).toEqual({});
	});
});

describe("Who may change a look", () => {
	test("signed out 401, another site 403, no Steam account 409", async () => {
		expect((await equip("hat", SANTA_HAT.id)).status).toBe(401);
		expect((await request("/api/renown/cosmetics/me")).status).toBe(401);
		signIn(merc);
		const foreign = await request("/api/renown/cosmetics/equip", {
			body: JSON.stringify({ itemId: null, kind: "hat" }),
			headers: {
				"content-type": "application/json",
				origin: "https://example.invalid",
			},
			method: "PUT",
		});
		expect(foreign.status).toBe(403);
		signIn(EMAIL_ONLY);
		expect((await equip("hat", null)).status).toBe(409);
		expect((await request("/api/renown/cosmetics/me")).status).toBe(409);
	});

	test("the catalog is public and lists the Santa hat as earned", async () => {
		const answer = await json<{
			items: { id: string; source: { kind: string } }[];
		}>("/api/renown/cosmetics");
		expect(answer.status).toBe(200);
		expect(
			answer.data.items.find((item) => item.id === SANTA_HAT.id)?.source.kind
		).toBe("earned");
	});

	test("the catalog has no premium column item and no word of Plus while the column is hidden", async () => {
		const answer = await json<{
			items: { source: { kind: string; rule?: { pass?: string } } }[];
		}>("/api/renown/cosmetics");
		expect(answer.status).toBe(200);
		expect(answer.data.items.length).toBeGreaterThan(0);
		expect(
			answer.data.items.some((item) =>
				item.source.rule?.pass?.endsWith("-premium")
			)
		).toBe(false);
		expect(JSON.stringify(answer.data)).not.toMatch(ANY_PLUS);
	});
});
