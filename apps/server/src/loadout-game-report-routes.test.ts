import { describe, expect, test } from "bun:test";

import {
	database,
	expectSiteReadsAsSent,
	me,
	merc,
	PRIVATE_REPLY,
	SOLDIER_REPORT,
	START,
	type SteamReply,
	setClock,
	signIn,
	steamReplies,
	sync,
	useLoadoutRoutes,
} from "./loadout-routes-harness";

// What a newer plugin adds to a game server's `tfLoadout` report: each
// item's loadout position (tf_econ_data) and its details (tf2attributes).
// The routes' other answers are loadout-routes.test.ts.

useLoadoutRoutes();

type Item = Record<string, unknown>;

/** The merc's own loadout after one game report, with a private backpack. */
async function reportedLoadout(classId: string, items: Item[]) {
	steamReplies.set(merc.steamId, PRIVATE_REPLY);
	expect(await sync(merc.steamId, { tfLoadout: { classId, items } })).toBe(202);
	signIn(merc);
	const { body, response } = await me();
	expect(response.status).toBe(200);
	expect(body.source).toBe("game");
	return body;
}

function classItems(body: Record<string, unknown>, classId: string): Item[] {
	return (body.classes as Record<string, Item[]>)[classId] ?? [];
}

function storedGameClasses(): unknown {
	return database.documents("renown_tf_loadouts")[0]?.game;
}

describe("Item details from the game", () => {
	test("keeps each item's details and shows them as the site reads them", async () => {
		const body = await reportedLoadout("soldier", [
			{
				customName: "Example Launcher",
				defindex: 205,
				killstreak: 3,
				position: "primary",
				quality: 11,
				sheen: 2,
				slot: 0,
			},
			{
				australium: true,
				defindex: 6,
				position: "melee",
				quality: 11,
				slot: 2,
			},
			{
				defindex: 378,
				effect: 13,
				paint: 0xb8_38_3b,
				paintBlu: 0x58_85_a2,
				position: "head",
				quality: 5,
				slot: -1,
				style: 1,
			},
			{ defindex: 133, position: "secondary", quality: 6, slot: -1 },
		]);
		expect(classItems(body, "soldier")).toEqual([
			{
				customName: "Example Launcher",
				defindex: 205,
				killstreak: 3,
				position: "primary",
				quality: 11,
				sheen: 2,
			},
			{ defindex: 133, position: "secondary", quality: 6 },
			{ australium: true, defindex: 6, position: "melee", quality: 11 },
			{
				defindex: 378,
				effect: 13,
				paint: 0xb8_38_3b,
				paintBlu: 0x58_85_a2,
				position: "head",
				quality: 5,
				style: 1,
			},
		]);
		expectSiteReadsAsSent(body);
	});

	test("cleans a custom name before it is kept", async () => {
		const body = await reportedLoadout("scout", [
			{
				customName: "  \u0007Example Sister\n ",
				defindex: 13,
				quality: 6,
				slot: 0,
			},
			{ customName: "N".repeat(60), defindex: 23, quality: 6, slot: 1 },
			{ customName: " \t ", defindex: 0, quality: 6, slot: 2 },
			{
				customName: "\u{1F600}".repeat(30),
				defindex: 30_001,
				quality: 6,
				slot: -1,
			},
		]);
		const items = classItems(body, "scout");
		expect(items[0]?.customName).toBe("Example Sister");
		expect(items[1]?.customName).toBe("N".repeat(40));
		expect(items[2]).toEqual({ defindex: 0, position: "melee", quality: 6 });
		// 40 UTF-16 units, cut between characters: no half emoji.
		expect(items[3]?.customName).toBe("\u{1F600}".repeat(20));
		expectSiteReadsAsSent(body);
	});

	test("refuses malformed details and keeps nothing", async () => {
		const base = { defindex: 18, quality: 6, slot: 0 };
		const malformed: Item[] = [
			{ ...base, position: "taunt" },
			{ ...base, killstreak: 4 },
			{ ...base, killstreak: 0 },
			{ ...base, paint: 0x1_00_00_00 },
			{ ...base, paintBlu: -1 },
			{ ...base, effect: 0 },
			{ ...base, sheen: 256 },
			{ ...base, style: 0 },
			{ ...base, australium: false },
			{ ...base, customName: "x".repeat(161) },
			{ ...base, itemId: "4815162342" },
			{ ...base, quality: 32 },
		];
		for (const item of malformed) {
			expect(
				await sync(merc.steamId, {
					tfLoadout: { classId: "soldier", items: [item] },
				})
			).toBe(400);
		}
		expect(storedGameClasses()).toBeUndefined();
	});
});

describe("Positions from the game", () => {
	test("a reported position wins over the weapon slot", async () => {
		// A wearable the API's own list does not know: by its slot it would
		// be a cosmetic.
		const body = await reportedLoadout("soldier", [
			{ defindex: 1101, position: "secondary", quality: 6, slot: -1 },
			{ defindex: 24, position: "secondary", quality: 6, slot: 0 },
		]);
		expect(classItems(body, "soldier")).toEqual([
			{ defindex: 1101, position: "secondary", quality: 6 },
		]);
	});

	test("a cosmetic whose position is taken moves to a free cosmetic position", async () => {
		const body = await reportedLoadout("pyro", [
			{ defindex: 30_001, position: "misc", quality: 6, slot: -1 },
			{ defindex: 30_002, position: "misc", quality: 6, slot: -1 },
			{ defindex: 30_003, position: "head", quality: 6, slot: -1 },
			{ defindex: 30_004, position: "misc", quality: 6, slot: -1 },
			{ defindex: 21, position: "primary", quality: 6, slot: 0 },
			{ defindex: 40, position: "primary", quality: 6, slot: 0 },
		]);
		expect(classItems(body, "pyro")).toEqual([
			{ defindex: 21, position: "primary", quality: 6 },
			{ defindex: 30_003, position: "head", quality: 6 },
			{ defindex: 30_001, position: "misc", quality: 6 },
			{ defindex: 30_002, position: "misc2", quality: 6 },
		]);
	});

	test("an item without a position is placed by its slot, as before", async () => {
		const body = await reportedLoadout("spy", [
			{ defindex: 24, quality: 6, slot: 0 },
			{ defindex: 735, quality: 6, slot: 1 },
			{ defindex: 30_001, position: "misc", quality: 6, slot: -1 },
			{ defindex: 30_002, quality: 6, slot: -1 },
		]);
		expect(classItems(body, "spy")).toEqual([
			{ defindex: 24, position: "secondary", quality: 6 },
			{ defindex: 735, position: "building", quality: 6 },
			{ defindex: 30_002, position: "head", quality: 6 },
			{ defindex: 30_001, position: "misc", quality: 6 },
		]);
	});
});

describe("One document per merc", () => {
	test("a report writes its class alone; the other classes stay", async () => {
		const heavy = {
			classId: "heavy",
			items: [
				{
					defindex: 15,
					killstreak: 2,
					position: "primary",
					quality: 11,
					slot: 0,
				},
			],
		};
		expect(await sync(merc.steamId, { tfLoadout: SOLDIER_REPORT })).toBe(202);
		setClock(START + 5000);
		expect(await sync(merc.steamId, { tfLoadout: heavy })).toBe(202);
		setClock(START + 10_000);
		const soldier = {
			classId: "soldier",
			items: [
				{
					defindex: 228,
					paint: 0x2f_4f_4f,
					position: "primary",
					quality: 6,
					slot: 0,
				},
			],
		};
		expect(await sync(merc.steamId, { tfLoadout: soldier })).toBe(202);

		// One document, keyed by the SteamID64 (Mongo's _id is unique).
		const kept = database.documents("renown_tf_loadouts");
		expect(kept).toHaveLength(1);
		expect(kept[0]?._id).toBe(merc.steamId);
		expect(storedGameClasses()).toEqual({
			heavy: {
				at: new Date(START + 5000),
				items: [
					{ defindex: 15, killstreak: 2, position: "primary", quality: 11 },
				],
			},
			soldier: {
				at: new Date(START + 10_000),
				items: [
					{ defindex: 228, paint: 0x2f_4f_4f, position: "primary", quality: 6 },
				],
			},
		});
	});

	test("a report is capped: 12 items, and the sync body at 1 MB", async () => {
		const item = { defindex: 30_001, quality: 6, slot: -1 };
		expect(
			await sync(merc.steamId, {
				tfLoadout: {
					classId: "soldier",
					items: Array.from({ length: 13 }, () => item),
				},
			})
		).toBe(400);
		expect(
			await sync(merc.steamId, {
				tfLoadout: {
					classId: "soldier",
					items: [{ ...item, customName: "x".repeat(1_100_000) }],
				},
			})
		).toBe(413);
		expect(storedGameClasses()).toBeUndefined();
	});
});

describe("Custom names from Steam", () => {
	test("are cleaned the same way as the game's", async () => {
		const reply: SteamReply = () =>
			Response.json({
				result: {
					items: [
						{
							custom_name: ` \u0000Example ${"N".repeat(50)}`,
							defindex: 513,
							equipped: [{ class: 3, slot: 0 }],
							quality: 6,
						},
						{
							custom_name: "\n\t",
							defindex: 378,
							equipped: [{ class: 3, slot: 7 }],
							quality: 6,
						},
					],
					status: 1,
				},
			});
		steamReplies.set(merc.steamId, reply);
		signIn(merc);
		const { body } = await me();
		expect(classItems(body, "soldier")).toEqual([
			{
				customName: `Example ${"N".repeat(32)}`,
				defindex: 513,
				position: "primary",
				quality: 6,
			},
			{ defindex: 378, position: "head", quality: 6 },
		]);
		expectSiteReadsAsSent(body);
	});
});

describe("Strange counters", () => {
	const strange = [
		{ count: 8500, type: 0 },
		{ count: 56, type: 39 },
	];

	test("a game report keeps an item's counters, its own first", async () => {
		const body = await reportedLoadout("soldier", [
			{
				defindex: 205,
				killstreak: 3,
				position: "primary",
				quality: 11,
				sheen: 7,
				slot: 0,
				strange,
			},
			{ defindex: 54, position: "head", quality: 14, slot: -1 },
		]);
		expect(classItems(body, "soldier")).toEqual([
			{
				defindex: 205,
				killstreak: 3,
				position: "primary",
				quality: 11,
				sheen: 7,
				strange,
			},
			{ defindex: 54, position: "head", quality: 14 },
		]);
		expectSiteReadsAsSent(body);
	});

	test("the Steam backpack's kill eater attributes reach the loadout", async () => {
		const float = (raw: number) =>
			new Float32Array(new Uint32Array([raw]).buffer)[0];
		const bits = (value: number) =>
			new Uint32Array(new Float32Array([value]).buffer)[0];
		const reply: SteamReply = () =>
			Response.json({
				result: {
					items: [
						{
							attributes: [
								{ defindex: 214, float_value: float(8500), value: 8500 },
								{ defindex: 292, float_value: 0, value: 0 },
								{ defindex: 379, float_value: float(56), value: 56 },
								{ defindex: 380, float_value: 39, value: bits(39) },
							],
							defindex: 205,
							equipped: [{ class: 3, slot: 0 }],
							quality: 11,
						},
					],
					status: 1,
				},
			});
		steamReplies.set(merc.steamId, reply);
		signIn(merc);
		const { body } = await me();
		expect(classItems(body, "soldier")).toEqual([
			{ defindex: 205, position: "primary", quality: 11, strange },
		]);
		expectSiteReadsAsSent(body);
	});

	test("refuses malformed counters and keeps nothing", async () => {
		const base = { defindex: 205, quality: 11, slot: 0 };
		const malformed: Item[] = [
			{ ...base, strange: [] },
			{ ...base, strange: [{ count: -1, type: 0 }] },
			{ ...base, strange: [{ count: 2 ** 32, type: 0 }] },
			{ ...base, strange: [{ count: 1.5, type: 0 }] },
			{ ...base, strange: [{ count: 1, type: 1001 }] },
			{ ...base, strange: [{ count: 1 }] },
			{ ...base, strange: [{ count: 1, rank: "Hale's Own", type: 0 }] },
			{ ...base, strange: Array.from({ length: 7 }, () => strange[0]) },
		];
		const answers = await Promise.all(
			malformed.map((item) =>
				sync(merc.steamId, {
					tfLoadout: { classId: "soldier", items: [item] },
				})
			)
		);
		expect(answers).toEqual(malformed.map(() => 400));
		expect(storedGameClasses()).toBeUndefined();
	});
});
