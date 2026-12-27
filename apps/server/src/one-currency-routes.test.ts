import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { holdBars, releaseBars } from "./bars-ready";
import {
	database,
	defaultPayload,
	makePayload,
	postJson,
	request,
	resetRouteInvariants,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";
import { conversionLine } from "./shard-conversion";

// One currency (#178): the game server's side of Australium bars. The old
// spell balance turns into bars once, spells and imprints cost bars, and
// level-ups and Cursed crystals pay bars, each once. Example data only.

useRenownRoutes();

const steamId = defaultPayload.steamId;
const auth = { authorization: `Bearer ${syncToken}` };

function playerConfig(query: string) {
	return request(
		`/api/renown/player-config?serverId=teufort-01&steamId=${steamId}${query}`,
		{ headers: auth }
	);
}

async function barsConfig(shards: number) {
	const response = await playerConfig(`&currency=bars&shards=${shards}`);
	expect(response.status).toBe(200);
	return (await response.json()) as Record<string, unknown>;
}

function wallet() {
	return database
		.documents("renown_cosmetics")
		.find((doc) => doc._id === steamId);
}

function seedWallet(bars: number) {
	const now = new Date();
	database.seed("renown_cosmetics", [
		{
			_id: steamId,
			bars,
			createdAt: now,
			creditCount: 0,
			credited: [],
			equipped: {},
			owned: [],
			updatedAt: now,
		},
	]);
}

function buy(itemId: string, kind: "imprint" | "spell") {
	return postJson(
		"/api/renown/spell-shop/server-purchase",
		{ itemId, kind, serverId: "teufort-01", steamId },
		auth
	);
}

function grant(grants: unknown[]) {
	return postJson(
		"/api/renown/bars/server-grant",
		{ grants, serverId: "teufort-01", steamId },
		auth
	);
}

describe("One currency: the old spell balance", () => {
	beforeEach(resetRouteInvariants);
	afterEach(releaseBars);

	test("turns into bars once, at five to a bar, rounded up", async () => {
		const first = await barsConfig(203);
		expect(first).toMatchObject({
			bars: 41,
			conversion: { bars: 41, shards: 203 },
			ownedSpellItems: [],
			ownedSpells: [],
		});
		expect(wallet()).toMatchObject({
			bars: 41,
			shardConversion: { bars: 41, rate: 5, shards: 203 },
		});

		// Again, and with another balance: nothing more is paid.
		expect(await barsConfig(203)).toMatchObject({ bars: 41 });
		expect(await barsConfig(5000)).toMatchObject({
			bars: 41,
			conversion: { bars: 41, shards: 203 },
		});
		expect(wallet()).toMatchObject({ bars: 41 });
		const entries = database
			.documents("renown_bar_ledger")
			.filter((entry) => entry.key === "shard-conversion");
		expect(entries).toHaveLength(1);
		expect(entries[0]).toMatchObject({
			amount: 41,
			applied: true,
			shards: 203,
		});

		// The merc is told once, without the old currency's name.
		const notes = database.documents("renown_notifications");
		expect(notes).toHaveLength(1);
		expect(notes[0]).toMatchObject({
			body: conversionLine(203, 41),
			title: "Australium bars",
		});
		expect(String(notes[0]?.body)).not.toMatch(/shard/i);
	});

	test("adds to the bars a merc already has", async () => {
		seedWallet(7);
		expect(await barsConfig(10)).toMatchObject({
			bars: 9,
			conversion: { bars: 2, shards: 10 },
		});
	});

	test("a merc with none is paid and told nothing, and stays open", async () => {
		expect(await barsConfig(0)).toMatchObject({ bars: 0, conversion: null });
		expect(wallet()).toBeUndefined();
		expect(database.documents("renown_bar_ledger")).toHaveLength(0);
		expect(database.documents("renown_notifications")).toHaveLength(0);
		// A balance that shows later still counts.
		expect(await barsConfig(400)).toMatchObject({
			bars: 80,
			conversion: { bars: 80, shards: 400 },
		});
	});

	test("counts what the merc's other game servers last synced", async () => {
		const row = (serverId: string, spellShards: number) => ({
			serverId,
			steamId,
			syncedAt: new Date(),
			xp: { spellShards },
		});
		database.seed("renown_server_progress", [
			// This server's own copy: its cookie is the truth, not this.
			row("teufort-01", 9000),
			row("expeditions-01", 525),
			// Not on the allow-list.
			row("retired-01", 7000),
		]);
		expect(await barsConfig(0)).toMatchObject({
			bars: 105,
			conversion: { bars: 105, shards: 525 },
		});
		expect(wallet()).toMatchObject({
			shardConversion: {
				servers: [{ serverId: "expeditions-01", shards: 525 }],
			},
		});
		// The other server asks later: nothing more.
		const other = await request(
			`/api/renown/player-config?serverId=expeditions-01&steamId=${steamId}&currency=bars&shards=525`,
			{ headers: auth }
		);
		expect(await other.json()).toMatchObject({ bars: 105 });
	});

	test("waits while the wallets are held, then converts once", async () => {
		holdBars();
		expect(await barsConfig(50)).toMatchObject({
			bars: null,
			conversion: null,
		});
		expect(wallet()?.shardConversion).toBeUndefined();
		releaseBars();
		expect(await barsConfig(50)).toMatchObject({
			bars: 10,
			conversion: { bars: 10, shards: 50 },
		});
	});

	test("an older game server's player config is answered as before", async () => {
		// No site record: the answer an older plugin has always had.
		const none = await playerConfig("&shards=300");
		expect(none.status).toBe(404);
		expect(await none.json()).toEqual({ error: "No remote spell loadout" });
		database.seed("renown_spell_loadouts", [
			{
				_id: steamId,
				ownedSpellItems: ["spell-bats"],
				spellShards: 12,
				weaponSpells: { primary: "spell: bats" },
			},
		]);
		const response = await playerConfig("");
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			ownedSpellItems: ["spell-bats"],
			spellShards: 12,
			weaponSpells: { melee: null, primary: "spell: bats", secondary: null },
		});
		expect(database.documents("renown_cosmetics")).toHaveLength(0);
		expect(database.documents("renown_bar_ledger")).toHaveLength(0);
	});
});

describe("One currency: an older game server on this API", () => {
	beforeEach(resetRouteInvariants);
	afterEach(releaseBars);

	test("keeps syncing, hears its milestones, and converts after it updates", async () => {
		// The API ships first, so the old plugin runs against it until its next
		// map change: its sync carries the old balance and asks for no bars.
		const oldSync = (sequence: number, spellShards: number) =>
			postJson(
				"/api/renown/server-sync",
				{
					...makePayload({ sequence }),
					classXp: { pyro: 60_000 },
					xp: { ...defaultPayload.xp, spellShards },
				},
				auth
			);
		const first = await oldSync(1, 96);
		expect(first.status).toBe(202);
		const { levels } = (await first.json()) as {
			levels: Record<string, unknown>[];
		};
		// The fields it reads are there. It reads a missing "shards" as 0.
		expect(levels.length).toBeGreaterThan(0);
		for (const news of levels) {
			expect(typeof news.key).toBe("string");
			expect(typeof news.kind).toBe("string");
			expect(typeof news.name).toBe("string");
			expect(Number(news.bars)).toBeGreaterThan(0);
		}
		expect((await playerConfig("")).status).toBe(404);

		// It goes on earning the old currency, which the API keeps as sent.
		expect((await oldSync(2, 121)).status).toBe(202);
		expect((await playerConfig("")).status).toBe(404);
		expect(database.documents("renown_server_progress")).toHaveLength(1);
		expect(database.documents("renown_server_progress")[0]?.xp).toMatchObject({
			spellShards: 121,
		});
		expect(wallet()?.shardConversion).toBeUndefined();

		// The updated plugin sends its whole balance, and that is converted.
		expect(await barsConfig(121)).toMatchObject({
			conversion: { bars: 25, shards: 121 },
		});
		expect(await barsConfig(121)).toMatchObject({
			conversion: { bars: 25, shards: 121 },
		});
		expect(
			database
				.documents("renown_bar_ledger")
				.filter((entry) => entry.key === "shard-conversion")
		).toHaveLength(1);
	});
});

describe("One currency: spells and imprints in game", () => {
	beforeEach(resetRouteInvariants);
	afterEach(releaseBars);

	test("cost their price in bars, once", async () => {
		seedWallet(30);
		const fireball = await buy("spell-fireball", "spell");
		expect(fireball.status).toBe(200);
		expect(await fireball.json()).toEqual({
			bars: 22,
			charged: true,
			owned: true,
		});
		const again = await buy("spell-fireball", "spell");
		expect(await again.json()).toEqual({
			bars: 22,
			charged: false,
			owned: true,
		});

		// An imprint is a separate purchase.
		const imprint = await buy("spell-fireball", "imprint");
		expect(await imprint.json()).toMatchObject({ bars: 14, charged: true });
		expect(await barsConfig(0)).toMatchObject({
			bars: 14,
			ownedSpellItems: ["spell-fireball"],
			ownedSpells: ["spell-fireball"],
		});
		expect(
			database
				.documents("renown_bar_ledger")
				.filter((entry) => Number(entry.amount) < 0)
				.map((entry) => [entry.key, entry.amount])
		).toEqual([
			["buy:spell:spell-fireball", -8],
			["buy:imprint:spell-fireball", -8],
		]);
	});

	test("are refused without the bars, and nothing is spent", async () => {
		seedWallet(16);
		const skeletons = await buy("spell-skeleton-horde", "spell");
		expect(skeletons.status).toBe(409);
		expect(await skeletons.json()).toEqual({
			bars: 16,
			error: "Not enough Australium bars",
			reason: "poor",
		});
		expect(wallet()).toMatchObject({ bars: 16 });
		expect(wallet()?.spells ?? []).toEqual([]);
	});

	test("the old spell balance never pays", async () => {
		database.seed("renown_server_progress", [
			{
				serverId: "expeditions-01",
				steamId,
				syncedAt: new Date(),
				xp: { spellShards: 5000 },
			},
		]);
		const response = await buy("spell-bats", "spell");
		expect(response.status).toBe(409);
		expect(await response.json()).toMatchObject({ bars: 0, reason: "poor" });
	});

	test("refuses an unknown item, a golden finish as a spell and held wallets", async () => {
		seedWallet(100);
		expect((await buy("spell-unknown", "spell")).status).toBe(400);
		expect((await buy("golden-finish", "spell")).status).toBe(400);
		expect((await buy("golden-finish", "imprint")).status).toBe(200);
		holdBars();
		expect((await buy("spell-bats", "spell")).status).toBe(503);
		releaseBars();
		expect(wallet()).toMatchObject({ bars: 76 });
	});

	test("refuses a caller without the game server token", async () => {
		const response = await postJson("/api/renown/spell-shop/server-purchase", {
			itemId: "spell-bats",
			kind: "spell",
			serverId: "teufort-01",
			steamId,
		});
		// The game server routes answer 503 to a caller without the token.
		expect(response.status).toBe(503);
		expect(database.documents("renown_cosmetics")).toHaveLength(0);
	});
});

describe("One currency: bars a game server reports", () => {
	beforeEach(resetRouteInvariants);
	afterEach(releaseBars);

	test("level-ups and Cursed crystals pay their bars, each once", async () => {
		const grants = [
			{ kind: "career-level", level: 12 },
			{ kind: "season-level", level: 7 },
			{ id: "wave-3-chaos-1", kind: "chaos-crystal" },
		];
		const first = await grant(grants);
		expect(first.status).toBe(200);
		expect(await first.json()).toEqual({ bars: 5, paid: 5 });
		const again = await grant(grants);
		expect(await again.json()).toEqual({ bars: 5, paid: 0 });
		expect(wallet()).toMatchObject({ bars: 5 });
	});

	test("a season level that waited pays in the season it was reached in", async () => {
		const level = { kind: "season-level", level: 7 };
		const past = { ...level, seasonNumber: 0 };
		const twice = await Promise.all([grant([past]), grant([past])]);
		expect(twice.map((response) => response.status)).toEqual([200, 200]);
		await grant([level]);
		// A season that has not come yet is this one.
		await grant([{ ...level, seasonNumber: 100_000 }]);
		const keys = database
			.documents("renown_bar_ledger")
			.map((entry) => String(entry.key));
		expect(keys.filter((key) => key === "season-levelup:0:7")).toHaveLength(1);
		expect(
			keys.filter((key) => key.startsWith("season-levelup:"))
		).toHaveLength(2);
	});

	test("refuses a grant outside the known kinds", async () => {
		expect((await grant([{ kind: "spell-shards", level: 3 }])).status).toBe(
			400
		);
		expect(
			(await grant([{ bars: 500, kind: "career-level", level: 3 }])).status
		).toBe(400);
		expect(database.documents("renown_cosmetics")).toHaveLength(0);
	});
});
