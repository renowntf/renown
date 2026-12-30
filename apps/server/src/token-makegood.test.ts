import { beforeEach, describe, expect, test } from "bun:test";
import type { Db } from "mongodb";

import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { claimTokenGrant, readTokenClaims } from "./token-grants";
import { MAKEGOOD_262, TOKEN_GRANTS } from "./token-grants-model";
import {
	countMakegoodGrants,
	grantMakegood,
	type MakegoodBackup,
	planMakegood,
	type ServerRecords,
	tokenKeyOfCookie,
} from "./token-makegood";

// Who gets the token for the ones lost before #262, and that they get it
// once (#269). Example data only: the mercs and their tokens are made up.

const MERC = "76561198000000001";
const OTHER = "76561198000000003";
/** MERC, as SourceMod saves a player. */
const MERC_PLAYER = "STEAM_0:1:19867136";

function server(records: Partial<ServerRecords>): ServerRecords {
	return { cookies: [], pickedUp: [], ...records };
}

const saved = (name: string, value: string) => ({
	name,
	player: MERC_PLAYER,
	value,
});

describe("who lost tokens", () => {
	test("a token cookie is known by its name, cut to 29 characters or not", () => {
		expect(tokenKeyOfCookie("renown_class_token_scout_free")).toBe(
			"class:freelance:scout"
		);
		expect(tokenKeyOfCookie("renown_class_token_engineer_c")).toBe(
			"class:commando:engineer"
		);
		expect(tokenKeyOfCookie("renown_weapon_token_sec_merce")).toBe(
			"weapon:mercenary:secondary"
		);
		expect(tokenKeyOfCookie("renown_weapon_token_secondary")).toBe(
			"weapon:freelance:secondary"
		);
		expect(tokenKeyOfCookie("renown_career_xp")).toBeNull();
		expect(tokenKeyOfCookie("renown_class_token_civilian_f")).toBeNull();
	});

	test("a merc whose saved count went to 0 is affected", () => {
		const plan = planMakegood(
			[
				server({
					cookies: [saved("renown_class_token_scout_free", "0")],
					pickedUp: [{ steamId: MERC, tokens: 1 }],
				}),
			],
			[]
		);
		expect(plan).toEqual({ affected: [MERC], checked: 1, crafted: 0 });
	});

	test("drops and saved tokens are added up over every game server", () => {
		const servers = [
			server({
				cookies: [saved("renown_class_token_scout_free", "2")],
				pickedUp: [{ steamId: MERC, tokens: 2 }],
			}),
			server({
				cookies: [saved("renown_weapon_token_melee_fre", "1")],
				pickedUp: [{ steamId: MERC, tokens: 1 }],
			}),
		];
		expect(planMakegood(servers, []).affected).toEqual([]);
		const more = server({ pickedUp: [{ steamId: MERC, tokens: 1 }] });
		expect(planMakegood([...servers, more], []).affected).toEqual([MERC]);
	});

	test("tokens only the website still has are not lost, and count once", () => {
		const row = (count: number) => ({
			inventory: { tokens: { "class:freelance:scout": count } },
			steamId: MERC,
		});
		const servers = [
			server({
				cookies: [saved("renown_class_token_scout_free", "1")],
				pickedUp: [{ steamId: MERC, tokens: 2 }],
			}),
		];
		expect(planMakegood(servers, [row(2)]).affected).toEqual([]);
		expect(planMakegood(servers, [row(1)]).affected).toEqual([MERC]);
	});

	test("crafting is no loss: a Mercenary token took 20", () => {
		const crafted = (tokens: number) =>
			planMakegood(
				[
					server({
						cookies: [saved("renown_class_token_heavy_merc", "1")],
						pickedUp: [{ steamId: MERC, tokens }],
					}),
				],
				[]
			);
		expect(crafted(20)).toEqual({ affected: [], checked: 1, crafted: 1 });
		expect(crafted(21)).toEqual({ affected: [MERC], checked: 1, crafted: 0 });
	});

	test("a merc who never picked up a token is not checked", () => {
		const plan = planMakegood(
			[server({ cookies: [saved("renown_class_token_scout_free", "0")] })],
			[{ steamId: OTHER }]
		);
		expect(plan).toEqual({ affected: [], checked: 0, crafted: 0 });
	});
});

describe("the grant", () => {
	const database = createFakeMongoClient();
	const db = database as unknown as Db;
	const now = new Date("2026-12-30T12:00:00Z");
	let backups: MakegoodBackup[] = [];
	const keep = async (backup: MakegoodBackup) => {
		backups.push(backup);
	};
	beforeEach(() => {
		database.clear();
		backups = [];
	});

	test("run twice, it gives each merc one claim", async () => {
		expect(await grantMakegood(db, [MERC, OTHER], now, keep)).toBe(2);
		expect(await grantMakegood(db, [MERC, OTHER], now, keep)).toBe(0);
		expect(database.documents(TOKEN_GRANTS)).toHaveLength(2);
		expect(await countMakegoodGrants(db, [MERC, OTHER])).toBe(2);
		expect(await readTokenClaims(db, MERC)).toEqual([MAKEGOOD_262]);
	});

	test("run again after a claim, it gives nothing back", async () => {
		await grantMakegood(db, [MERC], now, keep);
		await claimTokenGrant(db, MERC, MAKEGOOD_262, "class:freelance:spy", now);
		expect(await grantMakegood(db, [MERC], now, keep)).toBe(0);
		expect(await readTokenClaims(db, MERC)).toEqual([]);
		expect(database.documents(TOKEN_GRANTS)[0]).toMatchObject({
			token: "class:freelance:spy",
		});
	});

	test("it keeps the affected rows first, and only those", async () => {
		database.seed("renown_server_progress", [
			{ serverId: "teufort-01", steamId: MERC },
			{ serverId: "teufort-01", steamId: OTHER },
		]);
		await grantMakegood(db, [MERC], now, keep);
		expect(backups).toEqual([
			{
				grants: [],
				progress: [expect.objectContaining({ steamId: MERC })],
			},
		]);
	});

	test("without a backup nothing is written", async () => {
		const full = async () => {
			throw new Error("No space left");
		};
		await expect(grantMakegood(db, [MERC], now, full)).rejects.toThrow(
			"No space left"
		);
		expect(database.documents(TOKEN_GRANTS)).toHaveLength(0);
	});
});
