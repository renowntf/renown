import { Database } from "bun:sqlite";
import { afterAll, describe, expect, mock, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// token-makegood.ts needs this file for its plan only, which is not tested
// here. Loading it starts the API's sign-in and database.
mock.module("../apps/server/src/progress-reads.ts", () => ({
	addCounts: () => ({}),
}));
const { LOST_TOKENS_FIXED_AT } = await import(
	"../apps/server/src/token-makegood"
);
const { readServerRecords } = await import("./token-makegood-records");

// Example data only: the merc and their drops are made up.

const folder = mkdtempSync(join(tmpdir(), "renown-makegood-"));
const FIXED = LOST_TOKENS_FIXED_AT.getTime() / 1000;
const MERC = "76561198000000001";

describe("a game server's saved records", () => {
	afterAll(() => rmSync(folder, { force: true, recursive: true }));

	test("the token cookies, and the token drops from before the fix", () => {
		const prefs = new Database(join(folder, "clientprefs-sqlite.sq3"));
		prefs.run("CREATE TABLE sm_cookies (id INTEGER PRIMARY KEY, name TEXT)");
		prefs.run(
			"CREATE TABLE sm_cookie_cache (player TEXT, cookie_id INTEGER, value TEXT, timestamp INTEGER)"
		);
		prefs.run(
			"INSERT INTO sm_cookies VALUES (1, 'renown_class_token_scout_free'), (2, 'renown_career_xp')"
		);
		prefs.run(
			"INSERT INTO sm_cookie_cache VALUES ('STEAM_0:1:7', 1, '3', 0), ('STEAM_0:1:7', 2, '900', 0)"
		);
		prefs.close();
		const renown = new Database(join(folder, "renown.sq3"));
		renown.run(
			"CREATE TABLE drop_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, steam_id TEXT, kind TEXT, amount INTEGER, picked_at INTEGER)"
		);
		for (const [kind, at] of [
			["class-token", FIXED - 60],
			["weapon-token", FIXED - 1],
			["bar-crystal", FIXED - 60],
			["class-token", FIXED],
		] as const) {
			renown.run(
				"INSERT INTO drop_ledger (steam_id, kind, amount, picked_at) VALUES (?, ?, 1, ?)",
				[MERC, kind, at]
			);
		}
		renown.close();
		expect(readServerRecords(folder)).toEqual({
			cookies: [
				{
					name: "renown_class_token_scout_free",
					player: "STEAM_0:1:7",
					value: "3",
				},
			],
			pickedUp: [{ steamId: MERC, tokens: 2 }],
		});
	});
});
