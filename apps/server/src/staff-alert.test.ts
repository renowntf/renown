import { beforeEach, describe, expect, test } from "bun:test";
import type { Db } from "mongodb";

import { createFakeMongoClient } from "./test-helpers/fake-mongo";

const { alertStaleStaffSync } = await import("./staff-alert");

// What staff get when a game server stops fetching its admins and bans.
// Example data only.

const database = createFakeMongoClient();
const db = database as unknown as Db;
const NOW = new Date("2026-12-01T12:00:00.000Z");
const SERVER = "teufort-01";
const OWNER = "76561198000009099";
const MINUTE = 60_000;
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * MINUTE);

function seed(
	synced: Date | null,
	reported: Date | null,
	row: Record<string, unknown> = {}
): void {
	database.seed(
		"renown_staff_sync",
		synced ? [{ _id: SERVER, lastSyncAt: synced, serverId: SERVER }] : []
	);
	database.seed(
		"renown_server_heartbeats",
		reported
			? [
					{
						_id: SERVER,
						label: "Example Server",
						serverId: SERVER,
						syncedAt: reported,
						...row,
					},
				]
			: []
	);
}

const look = (now = NOW) => alertStaleStaffSync(db, [SERVER], now);
const titles = () =>
	database.documents("renown_notifications").map((doc) => doc.title);

describe("a server whose staff sync is stale", () => {
	beforeEach(() => {
		for (const name of ["account", "renown_notifications", "user"]) {
			database.seed(name, []);
		}
		database.seed("renown_staff_admins", [
			{
				_id: OWNER,
				addedBy: { id: "example", name: "Example" },
				flags: "z",
				immunity: 99,
				name: "Example Owner",
				role: "owner",
				servers: ["*"],
				steamId: OWNER,
				updatedAt: ago(0),
			},
		]);
	});

	test("still reports: only the list is old, told once", async () => {
		seed(ago(11), ago(1));
		expect(await look()).toBe(1);
		expect(await look()).toBe(0);
		expect(titles()).toEqual(["Staff sync stopped on Example Server"]);
	});

	test("sends no report: it may be down, and the card says so", async () => {
		seed(ago(11), ago(12));
		expect(await look()).toBe(1);
		expect(await look(new Date(NOW.getTime() + 5 * MINUTE))).toBe(0);
		const [card] = database.documents("renown_notifications");
		expect(card).toMatchObject({
			link: "/admin/servers",
			title: "Example Server does not answer",
		});
		expect(String(card?.body)).toContain("no report since 11:48 UTC");
		expect(String(card?.body)).not.toContain("can still join");
	});

	test("asleep, never synced or gone for days: no card", async () => {
		seed(ago(60), ago(60), { asleepAt: ago(59) });
		expect(await look()).toBe(0);
		seed(null, ago(60));
		expect(await look()).toBe(0);
		seed(ago(3 * 24 * 60), ago(3 * 24 * 60));
		expect(await look()).toBe(0);
		expect(titles()).toEqual([]);
	});

	test("a fresh sync is no news", async () => {
		seed(ago(2), ago(60));
		expect(await look()).toBe(0);
	});
});
