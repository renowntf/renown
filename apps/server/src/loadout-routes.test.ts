import { describe, expect, test } from "bun:test";

import {
	database,
	EMAIL_ONLY,
	expectSiteReadsAsSent,
	me,
	merc,
	other,
	PRIVATE_REPLY,
	PUBLIC_REPLY,
	player,
	SOLDIER_REPORT,
	START,
	type SteamReply,
	setClock,
	signIn,
	signOut,
	steam,
	steamReplies,
	sync,
	testEnv,
	useLoadoutRoutes,
} from "./loadout-routes-harness";

// The loadout routes' answers. When Steam is asked (the stored copy, joins,
// Refresh, the budget and back-off) is loadout-cache-routes.test.ts.

useLoadoutRoutes();

describe("Own loadout", () => {
	test("needs a sign-in with a linked Steam ID", async () => {
		const guest = await me();
		expect(guest.response.status).toBe(401);
		signIn(EMAIL_ONLY);
		expect((await me()).response.status).toBe(409);
		expect(steam.calls).toBe(0);
	});

	test("a public backpack is the loadout each class wears", async () => {
		steamReplies.set(merc.steamId, PUBLIC_REPLY);
		signIn(merc);
		const { body, response } = await me();
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe("private, no-store");
		expect(body).toEqual({
			asOf: new Date(START).toISOString(),
			classes: {
				heavy: [
					{ australium: true, defindex: 15, position: "primary", quality: 11 },
					{
						defindex: 378,
						paint: 0xb8_38_3b,
						paintBlu: 0x58_85_a2,
						position: "head",
						quality: 6,
					},
				],
				soldier: [
					{
						customName: "Example Launcher",
						defindex: 205,
						killstreak: 3,
						position: "primary",
						quality: 11,
						sheen: 2,
						strange: [{ count: 1234, type: 0 }],
					},
					{
						defindex: 378,
						paint: 0xb8_38_3b,
						paintBlu: 0x58_85_a2,
						position: "head",
						quality: 6,
					},
				],
			},
			fetchedAt: new Date(START).toISOString(),
			lastRun: {},
			private: false,
			source: "steam",
		});
		expectSiteReadsAsSent(body);
		// Nothing of the trade data is passed on, nor kept.
		expect(JSON.stringify(body)).not.toContain("original_id");
		expect(
			JSON.stringify(database.documents("renown_tf_loadouts"))
		).not.toContain("original_id");
	});

	test("a private backpack with no game report wears stock", async () => {
		steamReplies.set(merc.steamId, PRIVATE_REPLY);
		signIn(merc);
		const { body, response } = await me();
		expect(response.status).toBe(200);
		expect(body).toEqual({
			asOf: new Date(START).toISOString(),
			classes: {},
			fetchedAt: new Date(START).toISOString(),
			lastRun: {},
			private: true,
			source: "steam",
		});
		expectSiteReadsAsSent(body);
		// "Check again" is a Refresh with the same cooldown.
		await me(true);
		expect(steam.calls).toBe(1);
		setClock(START + 60_000);
		await me(true);
		expect(steam.calls).toBe(2);
	});

	test("a private backpack shows what a game server saw the merc wear", async () => {
		steamReplies.set(merc.steamId, PRIVATE_REPLY);
		expect(await sync(merc.steamId, { tfLoadout: SOLDIER_REPORT })).toBe(202);
		setClock(START + 5000);
		expect(
			await sync(merc.steamId, {
				tfLoadout: {
					classId: "spy",
					items: [
						{ defindex: 24, quality: 0, slot: 0 },
						{ defindex: 735, quality: 0, slot: 1 },
						{ defindex: 4, quality: 0, slot: 2 },
						{ defindex: 27, quality: 0, slot: 3 },
						{ defindex: 30, quality: 0, slot: 4 },
					],
				},
			})
		).toBe(202);
		signIn(merc);
		const { body, response } = await me();
		expect(response.status).toBe(200);
		expect(body).toEqual({
			asOf: new Date(START + 5000).toISOString(),
			classes: {
				soldier: [
					{ defindex: 18, position: "primary", quality: 0 },
					{ defindex: 133, position: "secondary", quality: 6 },
					{ defindex: 6, position: "melee", quality: 0 },
					{ defindex: 378, position: "head", quality: 6 },
					{ defindex: 183, position: "misc", quality: 6 },
				],
				spy: [
					{ defindex: 24, position: "secondary", quality: 0 },
					{ defindex: 4, position: "melee", quality: 0 },
					{ defindex: 27, position: "pda", quality: 0 },
					{ defindex: 30, position: "pda2", quality: 0 },
					{ defindex: 735, position: "building", quality: 0 },
				],
			},
			fetchedAt: new Date(START + 5000).toISOString(),
			lastRun: {},
			private: false,
			source: "game",
		});
		expectSiteReadsAsSent(body);

		// Others see a private backpack: the game report is the merc's own.
		signOut();
		const seen = await player(merc.steamId);
		expect(seen.body.private).toBe(true);
		expect(seen.body.classes).toEqual({});
		// One read, at the first sync; the views used the stored copy.
		expect(steam.calls).toBe(1);
	});

	test("a late report does not turn a class back", async () => {
		steamReplies.set(merc.steamId, PRIVATE_REPLY);
		setClock(START + 10_000);
		await sync(merc.steamId, { tfLoadout: SOLDIER_REPORT });
		setClock(START + 9000);
		await sync(merc.steamId, {
			tfLoadout: {
				classId: "soldier",
				items: [{ defindex: 127, quality: 6, slot: 0 }],
			},
		});
		setClock(START + 20_000);
		signIn(merc);
		const { body } = await me();
		expect(
			(body.classes as Record<string, { defindex: number }[]>).soldier?.[0]
				?.defindex
		).toBe(18);
	});

	test("without a Steam key, the game report or stock, and Steam is never asked", async () => {
		testEnv.STEAM_API_KEY = undefined;
		signIn(merc);
		const bare = await me();
		expect(bare.response.status).toBe(200);
		expect(bare.body).toMatchObject({ classes: {}, private: true });

		await sync(merc.steamId, { tfLoadout: SOLDIER_REPORT });
		const game = await me(true);
		expect(game.body.source).toBe("game");
		expect(game.body.private).toBe(false);

		const seen = await player(merc.steamId);
		expect(seen.response.status).toBe(200);
		expect(seen.body).toMatchObject({
			classes: {},
			lastRun: {},
			private: true,
		});
		expect(steam.calls).toBe(0);
	});
});

describe("Steam that misbehaves", () => {
	const broken: [string, SteamReply][] = [
		["not JSON", () => new Response("<html>Busy</html>", { status: 200 })],
		["a server error", () => new Response("{}", { status: 500 })],
		["no result", () => Response.json({ items: [] })],
		["a result of the wrong kind", () => Response.json({ result: "busy" })],
		["an unknown status", () => Response.json({ result: { status: 2 } })],
		[
			"too many items",
			() =>
				Response.json({
					result: {
						items: Array.from({ length: 10_001 }, () => ({ defindex: 1 })),
						status: 1,
					},
				}),
		],
		[
			"no answer at all",
			() => Promise.reject(new TypeError("The operation timed out")),
		],
	];
	for (const [name, reply] of broken) {
		test(`${name} answers 503, not a private backpack`, async () => {
			steamReplies.set(merc.steamId, reply);
			signIn(merc);
			const own = await me();
			expect(own.response.status).toBe(503);
			const seen = await player(merc.steamId);
			expect(seen.response.status).toBe(503);
			expect(seen.response.headers.get("cache-control")).toBe("no-store");
			// Nothing is kept of a bad answer.
			const kept = database.documents("renown_tf_loadouts");
			expect(kept.some((doc) => "steam" in doc)).toBe(false);
		});
	}

	test("with Steam down, the game report stands in", async () => {
		steamReplies.set(merc.steamId, () => new Response("{}", { status: 503 }));
		await sync(merc.steamId, { tfLoadout: SOLDIER_REPORT });
		signIn(merc);
		const { body, response } = await me();
		expect(response.status).toBe(200);
		expect(body.source).toBe("game");
	});
});

describe("Public loadout", () => {
	test("shows a public backpack to anyone, with a cache header", async () => {
		steamReplies.set(other.steamId, PUBLIC_REPLY);
		const { body, response } = await player(other.steamId);
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe(
			"public, max-age=60, stale-while-revalidate=300"
		);
		expect(body.private).toBe(false);
		expect(body.source).toBe("steam");
		expect(Object.keys(body.classes as object).sort()).toEqual([
			"heavy",
			"soldier",
		]);
		expectSiteReadsAsSent(body);
	});

	test("respects a private backpack: no game report, no upgrades", async () => {
		steamReplies.set(other.steamId, PRIVATE_REPLY);
		await sync(other.steamId, {
			tfLoadout: SOLDIER_REPORT,
			upgrades: {
				classId: "soldier",
				player: [{ id: "move speed bonus", level: 2 }],
				weapons: { primary: [{ id: "damage bonus", level: 3 }] },
			},
		});
		const { body, response } = await player(other.steamId);
		expect(response.status).toBe(200);
		expect(body).toEqual({
			asOf: new Date(START).toISOString(),
			classes: {},
			fetchedAt: new Date(START).toISOString(),
			lastRun: {},
			private: true,
			source: "steam",
		});
		expectSiteReadsAsSent(body);
	});

	test("asks Steam only for Renown mercs", async () => {
		expect((await player("not-a-steam-id")).response.status).toBe(400);
		const stranger = await player("76561198000077999");
		expect(stranger.response.status).toBe(404);
		expect(steam.calls).toBe(0);

		// A merc a game server reported, with no site account, is known. The
		// sync read their backpack; the view answers that copy.
		steamReplies.set("76561198000077998", PUBLIC_REPLY);
		await sync("76561198000077998");
		expect(steam.calls).toBe(1);
		expect((await player("76561198000077998")).response.status).toBe(200);
		expect(steam.calls).toBe(1);
	});

	test("Refresh on a profile reads nothing: it is the merc's own, on /me", async () => {
		steamReplies.set(other.steamId, PUBLIC_REPLY);
		await player(other.steamId, true);
		setClock(START + 3 * 60_000);
		await player(other.steamId, true);
		await player(other.steamId, true);
		expect(steam.calls).toBe(1);
	});
});

describe("Last run upgrades", () => {
	test("the upgrades a merc ended a run with, per class", async () => {
		steamReplies.set(merc.steamId, PUBLIC_REPLY);
		const upgrades = {
			classId: "soldier",
			player: [
				{ id: "move speed bonus", level: 2 },
				{ id: "dmg taken from blast reduced", level: 1 },
			],
			weapons: {
				primary: [
					{ id: "damage bonus", level: 4 },
					{ id: "clip size upgrade atomic", level: 5 },
				],
				secondary: [],
			},
		};
		expect(await sync(merc.steamId, { upgrades })).toBe(202);
		signIn(merc);
		const own = await me();
		expect(own.body.lastRun).toEqual({
			soldier: {
				at: new Date(START).toISOString(),
				player: upgrades.player,
				weapons: { primary: upgrades.weapons.primary },
			},
		});
		// A public backpack shows them to others too.
		const seen = await player(merc.steamId);
		expect(seen.body.lastRun).toEqual(own.body.lastRun);

		// The next run on that class replaces it.
		setClock(START + 60_000);
		await sync(merc.steamId, {
			upgrades: { classId: "soldier", player: [], weapons: {} },
		});
		const next = await me();
		expect(next.body.lastRun).toEqual({
			soldier: {
				at: new Date(START + 60_000).toISOString(),
				player: [],
				weapons: {},
			},
		});
	});

	test("a private backpack still shows the merc their last run", async () => {
		steamReplies.set(merc.steamId, PRIVATE_REPLY);
		await sync(merc.steamId, {
			upgrades: {
				classId: "medic",
				player: [],
				weapons: { secondary: [{ id: "uber duration bonus", level: 3 }] },
			},
		});
		signIn(merc);
		const { body } = await me();
		expect(body.private).toBe(true);
		expect(body.lastRun).toMatchObject({
			medic: {
				weapons: { secondary: [{ id: "uber duration bonus", level: 3 }] },
			},
		});
	});
});

describe("Sync fields", () => {
	test("are optional, so an older plugin still syncs", async () => {
		expect(await sync(merc.steamId)).toBe(202);
		const kept = database.documents("renown_tf_loadouts");
		expect(kept.some((doc) => "game" in doc || "lastRun" in doc)).toBe(false);
	});

	test("refuse a malformed report", async () => {
		expect(
			await sync(merc.steamId, {
				tfLoadout: {
					classId: "soldier",
					items: [{ defindex: 18, quality: 0, slot: 9 }],
				},
			})
		).toBe(400);
		expect(
			await sync(merc.steamId, {
				tfLoadout: { classId: "civilian", items: [] },
			})
		).toBe(400);
		expect(
			await sync(merc.steamId, {
				upgrades: {
					classId: "soldier",
					player: [{ id: "damage bonus", level: 0 }],
					weapons: {},
				},
			})
		).toBe(400);
		expect(
			await sync(merc.steamId, {
				upgrades: { classId: "soldier", player: [], weapons: { action: [] } },
			})
		).toBe(400);
	});
});
