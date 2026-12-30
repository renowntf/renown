import { beforeEach, describe, expect, test } from "bun:test";
import type { Db } from "mongodb";

import { XP_GRANTS } from "./birthday-records";
import { XP_DELIVERIES } from "./payout-delivery-model";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { crash, interruptedDb } from "./test-helpers/interrupted-db";
import { createTestEnv, mockRouteModules } from "./test-helpers/route-app";

// Owed XP when the API stops between two writes (#784). Example data only.

const database = createFakeMongoClient();
const db = database as unknown as Db;
mockRouteModules({
	collection: (name) => database.collection(name),
	env: createTestEnv(),
	session: () => null,
});

const { handOutXpGrants, settleXpGrants, xpGrantReport } = await import(
	"./xp-grant-delivery"
);

const steamId = "76561198000000784";
const HOME = "teufort-01";
const AWAY = "expeditions-01";
const NOW = new Date("2026-12-10T12:00:00.000Z");

const report = (...paid: string[]) => ({ hold: false, paid });

function handOut(on: Db, serverId = HOME, paid: string[] = []) {
	return handOutXpGrants(
		on,
		{ grantReport: report(...paid), hold: false, serverId, steamId },
		NOW
	);
}

const GRANTS = [
	{ label: "Example cake", xp: 500 },
	{ label: "Example duty", xp: 75 },
];

function oweBoth(): void {
	database.clear();
	database.seed(
		XP_GRANTS,
		GRANTS.map((grant, index) => ({
			...grant,
			_id: `example:${index}`,
			createdAt: new Date(NOW.getTime() + index - 60_000),
			paidAt: null,
			paidBy: null,
			source: "example",
			steamId,
		}))
	);
}

beforeEach(oweBoth);

describe("a hand-out that is cut short", () => {
	// Before its first grant is marked, between two, and after the last.
	for (const [name, nth] of [
		[XP_GRANTS, 1],
		[XP_GRANTS, 2],
		[XP_DELIVERIES, 1],
	] as const) {
		test(`goes on under the same id (${name}, write ${nth})`, async () => {
			await expect(
				handOut(interruptedDb(database, name, nth, crash))
			).rejects.toThrow("Example crash");
			const [open] = database.documents(XP_DELIVERIES);
			const next = await handOut(db);
			expect(next).toEqual({ grants: GRANTS, grantsId: String(open?._id) });
			expect(await handOut(db)).toEqual(next);
			expect(await handOut(db, AWAY)).toEqual({ grants: [] });
		});
	}

	test("another game server gets only what was not marked", async () => {
		await expect(
			handOut(interruptedDb(database, XP_GRANTS, 2, crash))
		).rejects.toThrow("Example crash");
		expect((await handOut(db, AWAY)).grants).toEqual(GRANTS.slice(1));
		expect((await handOut(db)).grants).toEqual(GRANTS.slice(0, 1));
	});

	test("grants of a delivery that is gone are owed again", async () => {
		await database
			.collection(XP_GRANTS)
			.updateOne(
				{ _id: "example:0" },
				{ $set: { deliveryId: "0123456789ab", paidAt: NOW, paidBy: HOME } }
			);
		const next = await handOut(db);
		expect(next.grants).toEqual(GRANTS);
		expect(next.grantsId).not.toBe("0123456789ab");
	});
});

test("a paid delivery that is settled half-way is settled by the next sync", async () => {
	const { grantsId = "" } = await handOut(db);
	const merc = { serverId: HOME, steamId };
	await expect(
		settleXpGrants(
			interruptedDb(database, XP_GRANTS, 2, crash),
			merc,
			report(grantsId),
			NOW
		)
	).rejects.toThrow("Example crash");
	await settleXpGrants(db, merc, report(grantsId), NOW);
	await settleXpGrants(db, merc, report(grantsId), NOW);
	expect(database.documents(XP_DELIVERIES)).toHaveLength(0);
	expect(await handOut(db, HOME, [grantsId])).toEqual({ grants: [] });
	expect(await handOut(db, AWAY)).toEqual({ grants: [] });
});

test("another merc's id settles nothing", async () => {
	const { grantsId = "" } = await handOut(db);
	await settleXpGrants(
		db,
		{ serverId: HOME, steamId: "76561198000000999" },
		report(grantsId),
		NOW
	);
	expect((await handOut(db)).grantsId).toBe(grantsId);
});

test("only the header says that a plugin knows the ids", () => {
	expect(xpGrantReport(undefined, "1")).toBeNull();
	expect(xpGrantReport("none", undefined)).toEqual({ hold: false, paid: [] });
	expect(xpGrantReport("0123456789ab, nonsense", "1")).toEqual({
		hold: true,
		paid: ["0123456789ab"],
	});
});
