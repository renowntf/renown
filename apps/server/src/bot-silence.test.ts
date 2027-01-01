import { beforeEach, describe, expect, test } from "bun:test";
import type { Db } from "mongodb";

import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { alertSilentBots, noteBotPull } from "./tickets/bot-silence";

// What staff get when a bot stops fetching their answers. Example data only.

const database = createFakeMongoClient();
const db = database as unknown as Db;
const START = Date.parse("2026-12-01T12:00:00.000Z");
const MINUTE = 60_000;
const OWNER = "76561198000009099";

const look = (minutes: number) =>
	alertSilentBots(db, new Date(START + minutes * MINUTE));
const pull = (channel: "discord" | "steam", minutes: number) =>
	noteBotPull(db, channel, START + minutes * MINUTE);

describe("a bot that stops fetching staff answers", () => {
	beforeEach(() => {
		for (const name of ["account", "renown_notifications", "user"]) {
			database.seed(name, []);
		}
		database.seed("renown_bot_pulls", []);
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
				updatedAt: new Date(START),
			},
		]);
	});

	test("is told once per outage, the other bot is left out", async () => {
		await pull("steam", 0);
		await pull("discord", 9);
		expect(await look(9)).toBe(0);
		expect(await look(11)).toBe(1);
		expect(await look(16)).toBe(0);
		expect(database.documents("renown_notifications")).toMatchObject([
			{ link: "/admin/support", title: "The Steam bot does not answer" },
		]);
		await pull("steam", 20);
		await pull("discord", 20);
		expect(await look(25)).toBe(0);
		await pull("discord", 30);
		expect(await look(31)).toBe(1);
	});

	test("one that was never here or is gone for days is no news", async () => {
		expect(await look(0)).toBe(0);
		await pull("steam", 0);
		expect(await look(25 * 60)).toBe(0);
	});
});
