import { beforeEach, describe, expect, test } from "bun:test";
import {
	BOARD_KIND_IDS,
	type BoardKindId,
	classXpForLevel,
	NO_BOARD_KINDS,
	NO_LEVEL_PICKS,
} from "@renown/game-data";

import {
	database,
	downCollections,
	forgetLevelPicks,
	request,
	resetRouteInvariants,
	useRenownRoutes,
} from "./renown-routes-harness";

// The per-board gate: one word per kind of board data, closed with zero
// rows, open from the first stored row of that kind and of no other, closed
// again when the read fails. The gate's single word is always open since
// 13 Dec 2026: the wall of maps stands on game data (board-kinds.ts
// CATALOG_PAGES), so Records opens with no rows at all. Then the picker answers beside it. Example data
// only: the mercs and runs below are made up.

useRenownRoutes();

const MERC = "76561197960265729";
const OTHER = "76561197960265730";

/** One stand-in row per kind, in the collection a game server's report fills. */
function rowOf(kind: BoardKindId): [string, Record<string, unknown>[]] {
	const now = new Date();
	const rows: Record<BoardKindId, [string, Record<string, unknown>]> = {
		gauntlet: [
			"renown_run_sessions",
			{ depth: 4, playlistId: "gauntlet", runId: "g1", steamId: MERC },
		],
		leaderboards: [
			"renown_leaderboard_entries",
			{ displayName: "Merc", scope: "career", steamId: MERC, value: 3 },
		],
		levels: [
			"renown_levels",
			{ _id: MERC, servers: { s1: { classXp: { pyro: 900 } } }, steamId: MERC },
		],
		modes: [
			"renown_run_sessions",
			{
				map: "mvm_decoy",
				playlistId: "raid",
				robots: 12,
				runId: "m1",
				steamId: MERC,
				syncedAt: now,
			},
		],
		mvmStats: ["renown_stat_totals", { career: { kills: 3 }, steamId: MERC }],
		runs: [
			"renown_run_sessions",
			{ map: "mvm_rottenburg", runId: "r1", steamId: MERC, syncedAt: now },
		],
		servers: [
			"renown_server_heartbeats",
			{ players: 2, serverId: "teufort-01", status: "live", syncedAt: now },
		],
		timer: [
			"renown_timer_pbs",
			{
				category: "any",
				missionId: "mvm_rottenburg_adv",
				period: "all",
				steamId: MERC,
				track: "mission",
			},
		],
		timerFeed: ["renown_timer_feed", { createdAt: now, runId: "srv:r1" }],
		weapons: [
			"renown_weapon_mastery",
			{ _id: MERC, counts: { "flame-thrower": { kills: 50 } }, steamId: MERC },
		],
	};
	const [collection, row] = rows[kind];
	return [collection, [row]];
}

/** What the gate's routes answer, every field a test reads. */
interface Answer {
	body: {
		boards?: readonly unknown[];
		class?: readonly string[];
		classes?: boolean;
		kinds?: Record<string, boolean>;
		mercs?: readonly string[];
		open?: boolean;
		quartermaster?: readonly string[];
		weapon?: readonly string[];
	};
	cache: string | null;
	status: number;
}

async function read(path: string): Promise<Answer> {
	const response = await request(path);
	return {
		body: (await response.json()) as Answer["body"],
		cache: response.headers.get("cache-control"),
		status: response.status,
	};
}

describe("GET /api/renown/records/open", () => {
	beforeEach(resetRouteInvariants);

	test("zero rows: every kind is closed, and the maps keep Records open", async () => {
		const answer = await read("/api/renown/records/open");
		expect(answer.status).toBe(200);
		expect(answer.body).toEqual({ kinds: NO_BOARD_KINDS, open: true });
		expect(answer.cache).toContain("public");
	});

	for (const kind of BOARD_KIND_IDS) {
		test(`one ${kind} row opens ${kind} and nothing else`, async () => {
			database.seed(...rowOf(kind));
			const { body } = await read("/api/renown/records/open");
			// Every kind fills a page, the MvM stats too (Stats > MvM stats).
			expect(body.open).toBe(true);
			for (const other of BOARD_KIND_IDS) {
				// A Gauntlet run or a mode's run is a run, too: it fills both
				// kinds.
				const filled =
					other === kind ||
					((kind === "gauntlet" || kind === "modes") && other === "runs");
				expect([other, body.kinds?.[other]]).toEqual([other, filled]);
			}
		});
	}

	test("a server heard from long ago is not one up now", async () => {
		database.seed("renown_server_heartbeats", [
			{ serverId: "old", syncedAt: new Date(Date.now() - 3_600_000) },
			{ private: true, serverId: "mine", syncedAt: new Date() },
		]);
		expect((await read("/api/renown/records/open")).body.kinds?.servers).toBe(
			false
		);
	});

	test("a server starting up or quiet is not one in a run", async () => {
		database.seed("renown_server_heartbeats", [
			{ players: 0, serverId: "idle", status: "quiet", syncedAt: new Date() },
			{
				players: 0,
				serverId: "boot",
				status: "starting",
				syncedAt: new Date(),
			},
		]);
		expect((await read("/api/renown/records/open")).body).toEqual({
			kinds: NO_BOARD_KINDS,
			open: true,
		});
	});

	test("a merc with zero XP is on no level board", async () => {
		database.seed("renown_levels", [
			{
				_id: MERC,
				servers: { s1: { classSeconds: { pyro: 60 }, classXp: { pyro: 0 } } },
				steamId: MERC,
			},
		]);
		const { body } = await read("/api/renown/records/open");
		expect(body.kinds?.levels).toBe(false);
	});

	test("a merc with no counted weapon is on no weapon board", async () => {
		database.seed("renown_weapon_mastery", [
			{ _id: MERC, counts: {}, steamId: MERC },
		]);
		const { body } = await read("/api/renown/records/open");
		expect(body.kinds?.weapons).toBe(false);
	});

	test("a run that is not a Gauntlet run opens no Gauntlet board", async () => {
		database.seed("renown_run_sessions", [
			{ depth: 0, playlistId: "gauntlet", runId: "g0" },
			{ depth: 5, playlistId: "missions", runId: "m1" },
		]);
		const { body } = await read("/api/renown/records/open");
		expect(body.kinds?.runs).toBe(true);
		expect(body.kinds?.gauntlet).toBe(false);
	});

	test("a mode run with nothing to rank opens no mode records", async () => {
		database.seed("renown_run_sessions", [
			{ playlistId: "raid", robots: 0, runId: "r0" },
			{ durationSeconds: 300, playlistId: "raid", runId: "r1" },
			{ playlistId: "missions", robots: 30, runId: "m1" },
		]);
		const { body } = await read("/api/renown/records/open");
		expect(body.kinds?.runs).toBe(true);
		expect(body.kinds?.modes).toBe(false);
	});

	test("a run a cheat was used in opens no Gauntlet board and no mode records", async () => {
		const runs = (["gauntlet", "modes"] as const).flatMap(
			(kind) => rowOf(kind)[1]
		);
		database.seed(
			"renown_run_sessions",
			runs.map((run) => ({ ...run, invalid: true }))
		);
		const { body } = await read("/api/renown/records/open");
		expect(body.kinds?.gauntlet).toBe(false);
		expect(body.kinds?.modes).toBe(false);
	});

	test("a kind whose rows cannot be read stays closed", async () => {
		for (const kind of BOARD_KIND_IDS) {
			database.seed(...rowOf(kind));
		}
		downCollections.add("renown_timer_pbs");
		try {
			const { body } = await read("/api/renown/records/open");
			expect(body.kinds?.timer).toBe(false);
			expect(body.kinds?.runs).toBe(true);
		} finally {
			downCollections.delete("renown_timer_pbs");
		}
		// The level picks answer is kept 30 s: ask again, not from the keep.
		forgetLevelPicks();
		downCollections.add("*");
		try {
			expect((await read("/api/renown/records/open")).body).toEqual({
				kinds: NO_BOARD_KINDS,
				open: true,
			});
		} finally {
			downCollections.delete("*");
		}
	});
});

describe("GET /api/renown/records/mercs", () => {
	beforeEach(resetRouteInvariants);
	const both = `/api/renown/records/mercs?ids=${MERC},${OTHER}`;

	test("zero rows: no merc has a page", async () => {
		const answer = await read(both);
		expect(answer.status).toBe(200);
		expect(answer.body).toEqual({ mercs: [] });
	});

	test("one timed run opens that merc's page only", async () => {
		database.seed(...rowOf("timer"));
		expect((await read(both)).body).toEqual({ mercs: [MERC] });
	});

	test("MvM stats alone open no merc page: a merc who has them was reported", async () => {
		database.seed("renown_stat_totals", [
			{ career: { kills: 1 }, steamId: OTHER },
		]);
		expect((await read(both)).body).toEqual({ mercs: [] });
	});

	test("a Renown account opens the merc's page, timed run or none", async () => {
		database.seed("renown_enlistments", [
			{ _id: "user-1", name: "Merc", steamId: MERC },
			{ _id: "user-2", name: "Mail only", steamId: null },
		]);
		expect((await read(both)).body).toEqual({ mercs: [MERC] });
	});

	test("a Steam sign-in alone opens the merc's page, and no other sign-in does", async () => {
		database.seed("account", [
			{ accountId: MERC, providerId: "steam", userId: "user-1" },
			{ accountId: OTHER, providerId: "github", userId: "user-2" },
		]);
		expect((await read(both)).body).toEqual({ mercs: [MERC] });
	});

	test("a merc a game server reported has a page too", async () => {
		database.seed("renown_server_progress", [
			{ serverId: "teufort-01", steamId: OTHER },
		]);
		expect((await read(both)).body).toEqual({ mercs: [OTHER] });
	});

	test("a merc on a weapon or class level board has a page", async () => {
		database.seed("renown_weapon_mastery", [
			{ _id: MERC, counts: { wrench: { kills: 3 } }, steamId: MERC },
		]);
		database.seed("renown_levels", [{ servers: {}, steamId: OTHER }]);
		expect((await read(both)).body).toEqual({ mercs: [MERC, OTHER] });
	});

	test("refuses anything but Steam ids", async () => {
		const refused = await Promise.all(
			["", "abc", `${MERC},x`].map((ids) =>
				read(`/api/renown/records/mercs?ids=${ids}`)
			)
		);
		expect(refused.map((answer) => answer.status)).toEqual([400, 400, 400]);
		const many = Array.from({ length: 101 }, (_, index) =>
			String(76_561_197_960_265_729n + BigInt(index))
		).join(",");
		expect((await read(`/api/renown/records/mercs?ids=${many}`)).status).toBe(
			400
		);
	});
});

describe("GET /api/renown/records/level-picks", () => {
	beforeEach(resetRouteInvariants);

	test("zero rows: no level board", async () => {
		expect((await read("/api/renown/records/level-picks")).body).toEqual(
			NO_LEVEL_PICKS
		);
	});

	test("one merc's pyro XP opens the pyro and All classes boards only", async () => {
		database.seed("renown_levels", [
			{
				_id: MERC,
				servers: { s1: { classXp: { pyro: classXpForLevel(3) } } },
				steamId: MERC,
			},
		]);
		expect((await read("/api/renown/records/level-picks")).body).toEqual({
			class: ["pyro"],
			classes: true,
			quartermaster: [],
			weapon: [],
		});
	});

	test("the answer is kept: a row stored since shows after the keep", async () => {
		expect((await read("/api/renown/records/level-picks")).body).toEqual(
			NO_LEVEL_PICKS
		);
		database.seed(...rowOf("levels"));
		expect((await read("/api/renown/records/level-picks")).body).toEqual(
			NO_LEVEL_PICKS
		);
		forgetLevelPicks();
		expect((await read("/api/renown/records/level-picks")).body.class).toEqual([
			"pyro",
		]);
	});

	test("one merc's flame thrower opens its weapon and Quartermaster boards", async () => {
		database.seed(...rowOf("weapons"));
		const { body } = await read("/api/renown/records/level-picks");
		expect(body.weapon).toEqual(["flame-thrower"]);
		expect(body.quartermaster).toEqual(["pyro"]);
		expect(body.class).toEqual([]);
	});
});

describe("GET /api/renown/records/board-picks", () => {
	beforeEach(resetRouteInvariants);
	const board = (track: string) =>
		`/api/renown/records/board-picks?missionId=mvm_rottenburg_adv&track=${track}`;

	test("zero rows: no board of the mission", async () => {
		expect((await read(board("mission"))).body).toEqual({ boards: [] });
	});

	test("one time opens its squad size and period only", async () => {
		database.seed(...rowOf("timer"));
		expect((await read(board("mission"))).body).toEqual({
			boards: [{ category: "any", period: "all" }],
		});
		expect((await read(board("blitz"))).body).toEqual({ boards: [] });
	});

	test("an earlier season is answered only when it is asked for", async () => {
		const [collection, [row]] = rowOf("timer");
		database.seed(collection, [
			{ ...row, _id: "all" },
			{ ...row, _id: "past", period: "season-0" },
		]);
		const all = { category: "any", period: "all" };
		expect((await read(board("mission"))).body).toEqual({ boards: [all] });
		expect((await read(`${board("mission")}&period=season-0`)).body).toEqual({
			boards: [all, { category: "any", period: "season-0" }],
		});
		expect((await read(`${board("mission")}&period=season-9`)).body).toEqual({
			boards: [all],
		});
	});

	test("refuses an unknown track or a bad mission id", async () => {
		const refused = await Promise.all(
			[
				"missionId=mvm_rottenburg_adv&track=nope",
				"missionId=BAD%20ID&track=mission",
				"track=mission",
				"missionId=mvm_rottenburg_adv&track=mission&period=BAD%20ID",
			].map((query) => read(`/api/renown/records/board-picks?${query}`))
		);
		expect(refused.map((answer) => answer.status)).toEqual([
			400, 400, 400, 400,
		]);
	});
});
