import { beforeEach, describe, expect, test } from "bun:test";
import { COSMETIC_CATALOG, cosmeticEarnRule } from "@renown/game-data";
import { sleep } from "bun";
import type { Db } from "mongodb";

import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { createTestEnv, mockRouteModules } from "./test-helpers/route-app";

// The items play pays (cosmetics-earned.ts): what a merc earned is looked up
// side by side, and each item is granted once.
// Example data only: the merc and the server below are made up.

const database = createFakeMongoClient();
mockRouteModules({
	collection: (name) => database.collection(name),
	env: createTestEnv(),
	session: () => null,
});

const { grantEarnedCosmetics } = await import("./cosmetics-earned");
const { ACHIEVEMENT_COINS } = await import("./achievement-store");
const { CLASS_MASTERY_RANKS } = await import("./mastery-store");

const MERC = "76561190000000042";
const NOW = new Date("2026-11-20T12:00:00.000Z");
const WALLETS = "renown_cosmetics";

/** The database, with one collection's reads answered by the test. */
function databaseWith(
	slow: string,
	answer: () => Promise<unknown[]>
): { asked: string[]; db: Db } {
	const asked: string[] = [];
	const db = {
		collection: (name: string) => {
			asked.push(name);
			return name === slow
				? { find: () => ({ limit: () => ({ toArray: answer }) }) }
				: database.collection(name);
		},
	} as unknown as Db;
	return { asked, db };
}

/** An item a contract pays, and that contract. */
function contractItem(): { contractId: string; id: string } {
	for (const item of COSMETIC_CATALOG) {
		const rule = cosmeticEarnRule(item);
		if (rule?.type === "contract") {
			return { contractId: rule.contractId, id: item.id };
		}
	}
	throw new Error("no item is paid by a contract");
}

const { contractId, id: paid } = contractItem();

beforeEach(() => {
	database.clear();
	database.seed("renown_server_progress", [
		{
			contracts: [{ completed: true, id: contractId }],
			seasonNumber: 0,
			serverId: "teufort-01",
			steamId: MERC,
			xp: { career: 0, season: 0 },
		},
	]);
});

describe("Earned items", () => {
	test("one slow source does not hold up the others", async () => {
		const gate = Promise.withResolvers<unknown[]>();
		const { asked, db } = databaseWith(CLASS_MASTERY_RANKS, () => gate.promise);
		const granting = grantEarnedCosmetics(db, MERC, NOW);
		await sleep(10);
		expect(asked).toContain(CLASS_MASTERY_RANKS);
		expect(asked).toContain(ACHIEVEMENT_COINS);
		expect(asked).toContain("renown_server_progress");
		// Nothing is written before every source has answered.
		expect(database.documents(WALLETS)).toEqual([]);
		gate.resolve([]);
		expect(await granting).toContain(paid);
	});

	test("each source is read once, and a second look grants nothing", async () => {
		const { asked, db } = databaseWith(CLASS_MASTERY_RANKS, () =>
			Promise.resolve([])
		);
		const granted = await grantEarnedCosmetics(db, MERC, NOW);
		expect(granted).toContain(paid);
		expect(new Set(granted).size).toBe(granted.length);
		const looks = asked.filter((name) => name === CLASS_MASTERY_RANKS);
		expect(looks).toHaveLength(1);
		expect(await grantEarnedCosmetics(db, MERC, NOW)).toEqual([]);
		expect(database.documents(WALLETS)[0]?.owned).toEqual(granted);
	});

	test("the level 150 item is paid to a career already in tier 2", async () => {
		const item = COSMETIC_CATALOG.find((one) => {
			const rule = cosmeticEarnRule(one);
			return rule?.type === "careerLevel" && rule.level === 150;
		});
		const look = async (career: number) => {
			database.clear();
			database.seed("renown_server_progress", [
				{
					seasonNumber: 0,
					serverId: "teufort-01",
					steamId: MERC,
					xp: { career, season: 0 },
				},
			]);
			return await grantEarnedCosmetics(database as unknown as Db, MERC, NOW);
		};
		const id = item?.id ?? "";
		expect(id).not.toBe("");
		expect(await look(455_499)).not.toContain(id);
		expect(await look(455_501)).toContain(id);
	});

	test("a source that fails grants nothing, and the next look does", async () => {
		const { db } = databaseWith(CLASS_MASTERY_RANKS, () =>
			Promise.reject(new Error("database away"))
		);
		await expect(grantEarnedCosmetics(db, MERC, NOW)).rejects.toThrow(
			"database away"
		);
		expect(database.documents(WALLETS)).toEqual([]);
		const whole = database as unknown as Db;
		expect(await grantEarnedCosmetics(whole, MERC, NOW)).toContain(paid);
	});
});
