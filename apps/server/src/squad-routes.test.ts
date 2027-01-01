import { describe, expect, test } from "bun:test";

import {
	ada,
	AVATAR,
	ben,
	clock,
	cy,
	dee,
	request,
	runOf,
	setSteamUp,
	signIn,
	squadOf,
	sync,
	useSquadRoutes,
} from "./squad-routes-harness";

// The squad on the end screen of a run. The class a merc shows as in the
// party and the lobby is in squad-class-routes.test.ts.

useSquadRoutes();

describe("The squad on the end screen", () => {
	test("everyone who played the run is listed, most damage first", async () => {
		await sync(ada, {
			run: runOf("run-a", {
				classId: "medic",
				damage: 1200,
				healing: 48_000,
				robots: 9,
			}),
		});
		await sync(ben, {
			run: runOf("run-a", {
				classId: "heavy",
				damage: 96_000,
				healing: 0,
				robots: 212,
			}),
		});
		await sync(cy, {
			run: runOf("run-a", {
				classId: "engineer",
				damage: 41_500,
				healing: 300,
				robots: 77,
			}),
		});
		signIn(ada);
		const squad = await squadOf("run-a");
		expect(squad).toEqual([
			{
				avatarUrl: AVATAR,
				classId: "heavy",
				damage: 96_000,
				displayName: "Steam Name 02",
				healing: 0,
				playerId: ben.steamId,
				robots: 212,
				you: false,
			},
			{
				// A picture that is not on one of Steam's hosts is dropped.
				avatarUrl: null,
				classId: "engineer",
				damage: 41_500,
				displayName: "Steam Name 03",
				healing: 300,
				playerId: cy.steamId,
				robots: 77,
				you: false,
			},
			{
				avatarUrl: AVATAR,
				classId: "medic",
				damage: 1200,
				// The reader shows under their own Renown name.
				displayName: ada.name,
				healing: 48_000,
				playerId: ada.steamId,
				robots: 9,
				you: true,
			},
		]);
	});

	test("the newest report of a merc counts, not the sum", async () => {
		await sync(ada, {
			run: runOf("run-b", { classId: "scout", damage: 100, robots: 1 }),
		});
		await sync(ada, {
			run: runOf("run-b", { classId: "soldier", damage: 900, robots: 14 }),
		});
		signIn(ada);
		const squad = await squadOf("run-b");
		expect(squad).toHaveLength(1);
		expect(squad[0]).toMatchObject({
			classId: "soldier",
			damage: 900,
			robots: 14,
			you: true,
		});
	});

	test("a merc from an older game server shows with no class or numbers", async () => {
		await sync(ada, {
			run: runOf("run-c", { classId: "pyro", damage: 500, robots: 4 }),
		});
		await sync(ben, { run: runOf("run-c") });
		signIn(ada);
		const squad = await squadOf("run-c");
		expect(squad.map((merc) => merc.playerId)).toEqual([
			ada.steamId,
			ben.steamId,
		]);
		expect(squad[1]).toMatchObject({
			classId: null,
			damage: null,
			healing: null,
			robots: null,
			you: false,
		});
	});

	test("a later sync without the fields keeps what was reported", async () => {
		await sync(ada, {
			run: runOf("run-d", { classId: "spy", damage: 700, robots: 6 }),
		});
		await sync(ada, { run: runOf("run-d") });
		signIn(ada);
		expect((await squadOf("run-d"))[0]).toMatchObject({
			classId: "spy",
			damage: 700,
			robots: 6,
		});
	});

	test("a run with the same id on another game server is another squad", async () => {
		await sync(ada, {
			run: runOf("run-e", { classId: "sniper", damage: 10 }),
		});
		await sync(dee, {
			run: runOf("run-e", { classId: "demoman", damage: 99_999 }),
			serverId: "expeditions-01",
		});
		signIn(ada);
		const squad = await squadOf("run-e");
		expect(squad.map((merc) => merc.playerId)).toEqual([ada.steamId]);
	});

	test("where every merc has a run of their own, the squad is who played at the same time", async () => {
		// A Raid (exp_rules.inc): the map and when the merc started. Each sync
		// below is a minute after the one before.
		const from = (minute: number, map = "pl_upward") =>
			`${map}-s${clock / 1000 + minute * 60}`;
		const ran = {
			ada: from(-15),
			ben: from(-13),
			// The next round on the same game server, after Ada's ended.
			benNext: from(3),
			cy: from(-14, "pl_badwater"),
			dee: from(-15),
		};
		await sync(ada, { run: runOf(ran.ada, { damage: 500 }) });
		await sync(ben, { run: runOf(ran.ben, { damage: 900 }) });
		await sync(cy, { run: runOf(ran.cy, { damage: 40 }) });
		await sync(dee, {
			run: runOf(ran.dee, { damage: 99 }),
			serverId: "raids-02",
		});
		await sync(ben, { run: runOf(ran.benNext, { damage: 7 }) });
		signIn(ada);
		expect(
			(await squadOf(ran.ada)).map((merc) => [merc.playerId, merc.damage])
		).toEqual([
			[ben.steamId, 900],
			[ada.steamId, 500],
		]);
		signIn(ben);
		expect((await squadOf(ran.benNext)).map((merc) => merc.playerId)).toEqual([
			ben.steamId,
		]);
	});

	test("only a merc who played the run can read its squad", async () => {
		await sync(ada, { run: runOf("run-f", { classId: "scout" }) });
		expect((await request("/api/renown/match?runId=run-f")).status).toBe(401);
		signIn(dee);
		expect((await request("/api/renown/match?runId=run-f")).status).toBe(404);
	});

	test("with Steam down the squad still shows, under stand-in names", async () => {
		await sync(ada, { run: runOf("run-g", { classId: "medic", damage: 5 }) });
		await sync(ben, { run: runOf("run-g", { classId: "heavy", damage: 50 }) });
		setSteamUp(false);
		signIn(ada);
		const squad = await squadOf("run-g");
		expect(squad.map((merc) => [merc.displayName, merc.avatarUrl])).toEqual([
			[`Steam ${ben.steamId.slice(-6)}`, null],
			[ada.name, AVATAR],
		]);
	});

	test("a number out of range fails the sync", async () => {
		for (const part of [
			{ damage: -1 },
			{ damage: 1.5 },
			{ robots: 1_000_001 },
			{ classId: "civilian" as never },
		]) {
			expect((await sync(ada, { run: runOf("run-h", part) })).status).toBe(400);
		}
	});
});
