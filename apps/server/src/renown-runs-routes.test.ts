import { beforeEach, describe, expect, test } from "bun:test";

import {
	database,
	defaultPayload,
	defaultRun,
	findLeaderboardEntry,
	leaderboardResponseSchema,
	makePayload,
	postJson,
	request,
	resetRouteInvariants,
	setSession,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";

// Route invariants of runs: MOTD records and tickets, run records and the
// leaderboard podium.

useRenownRoutes();

describe("Renown route invariants", () => {
	beforeEach(resetRouteInvariants);

	test("scopes match MOTD records to the Steam account that completed them", async () => {
		const steamId = defaultPayload.steamId;
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId: "merc-1" },
		]);
		database.seed("renown_run_sessions", [
			{
				completed: true,
				displayName: "Real merc",
				ducksEarned: 5,
				durationSeconds: 240,
				map: "mvm_rottenburg",
				missionId: "mvm-rottenburg-mission-1",
				mode: "rift",
				runId: "mvm-rottenburg-run-1",
				serverId: "teufort-01",
				stars: 5,
				stats: { creditsCollected: 4321, kills: 88 },
				steamId,
				syncedAt: new Date(),
				wave: 8,
				waveStars: [5, 5, 5, 5, 5, 5, 5, 5],
			},
		]);
		setSession({ user: { id: "merc-1", name: "Real merc" } });

		const match = await request("/api/renown/match?runId=mvm-rottenburg-run-1");
		expect(match.status).toBe(200);
		expect(await match.json()).toMatchObject({
			run: {
				displayName: "Real merc",
				stats: { creditsCollected: 4321, kills: 88 },
			},
			stats: { creditsCollected: 4321, kills: 88 },
		});

		setSession(null);
		const unauthenticated = await request(
			"/api/renown/match?runId=mvm-rottenburg-run-1"
		);
		expect(unauthenticated.status).toBe(401);
	});

	test("the match report carries the run's MvM scoreboard, none on older runs", async () => {
		const steamId = defaultPayload.steamId;
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId: "merc-1" },
		]);
		const row = {
			completed: true,
			map: "mvm_rottenburg",
			missionId: "mvm-rottenburg-mission-1",
			mode: "rift",
			serverId: "teufort-01",
			steamId,
			syncedAt: new Date(),
		};
		database.seed("renown_run_sessions", [
			{
				...row,
				runId: "with-board",
				scoreboard: { points: 412, supportPoints: 950, tankDamage: 18_000 },
			},
			{ ...row, runId: "older" },
		]);
		setSession({ user: { id: "merc-1", name: "Real merc" } });
		const scored = await request("/api/renown/match?runId=with-board");
		expect(((await scored.json()) as { run: unknown }).run).toMatchObject({
			scoreboard: { points: 412, supportPoints: 950, tankDamage: 18_000 },
		});
		const older = await request("/api/renown/match?runId=older");
		const body = (await older.json()) as { run: Record<string, unknown> };
		expect(body.run.scoreboard).toBeUndefined();
	});

	test("the match report tells a late joiner the squad's result, and stars by played wave", async () => {
		const steamId = defaultPayload.steamId;
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId: "merc-1" },
		]);
		const row = {
			completed: false,
			map: "mvm_rottenburg",
			missionId: "mvm-rottenburg-mission-1",
			mode: "rift",
			serverId: "teufort-01",
			steamId,
			syncedAt: new Date(),
			wave: 6,
			waveStars: [5, 4, 5, 4, 1, 3],
		};
		database.seed("renown_run_sessions", [
			{ ...row, runId: "joined-late", squadCompleted: true },
			{ ...row, runId: "lost", squadCompleted: false },
			{
				...row,
				playlistId: "blitz",
				runId: "blitz",
				waveStars: [0, 0, 0, 4, 1, 3],
			},
			{
				...row,
				playlistId: "blitz",
				runId: "blitz-lost-at-once",
				wave: 4,
				waveStars: [0, 0, 0, 0],
			},
			{
				...row,
				mode: "expedition",
				runId: "long",
				wave: 130,
				waveStars: [5, 5, 5],
			},
		]);
		setSession({ user: { id: "merc-1", name: "Real merc" } });
		const report = async (runId: string) => {
			const response = await request(`/api/renown/match?runId=${runId}`);
			const { run } = (await response.json()) as {
				run: Record<string, unknown>;
			};
			return run;
		};
		const late = await report("joined-late");
		expect(late).toMatchObject({ completed: false, squadCompleted: true });
		expect(late.waveStars).toEqual([5, 4, 5, 4, 1, 3]);
		expect(late.waveStarsFrom).toBeUndefined();
		expect(await report("lost")).toMatchObject({
			completed: false,
			squadCompleted: false,
		});
		expect(await report("blitz")).toMatchObject({
			waveStars: [4, 1, 3],
			waveStarsFrom: 4,
		});
		expect(await report("blitz-lost-at-once")).toMatchObject({
			waveStars: [0],
			waveStarsFrom: 4,
		});
		expect(await report("long")).toMatchObject({
			waveStars: [5, 5, 5],
			waveStarsFrom: 128,
		});
	});

	test("issues one-time portal and match MOTD tickets with the requested scope", async () => {
		const headers = { authorization: `Bearer ${syncToken}` };
		const portal = await postJson(
			"/api/renown/motd-ticket",
			{ serverId: "teufort-01", steamId: defaultPayload.steamId },
			headers
		);
		expect(portal.status).toBe(201);
		const match = await postJson(
			"/api/renown/motd-ticket",
			{
				purpose: "match",
				runId: "mvm-rottenburg-run-1",
				serverId: "teufort-01",
				steamId: defaultPayload.steamId,
			},
			headers
		);
		expect(match.status).toBe(201);
		expect(
			database
				.documents("renown_motd_tickets")
				.map((ticket) => ({ purpose: ticket.purpose, runId: ticket.runId }))
		).toEqual([
			{ purpose: "portal", runId: undefined },
			{ purpose: "match", runId: "mvm-rottenburg-run-1" },
		]);
	});

	test("a run keeps the server's private flag from when it was synced", async () => {
		const headers = { authorization: `Bearer ${syncToken}` };
		const sync = async (runId: string, sequence: number) => {
			const response = await postJson(
				"/api/renown/server-sync",
				makePayload({ run: { ...defaultRun, runId }, sequence }),
				headers
			);
			expect(response.status).toBe(202);
		};
		const flags = () =>
			database
				.documents("renown_run_sessions")
				.map((row) => [row.runId, row.private]);

		database.seed("renown_server_access", [
			{ _id: "teufort-01", allow: [defaultPayload.steamId], private: true },
		]);
		await sync("run-1", 1);
		expect(flags()).toEqual([["run-1", true]]);

		// The flag changes: later reports of that run leave its mark, and a new
		// run has none.
		await database
			.collection("renown_server_access")
			.deleteOne({ _id: "teufort-01" });
		await sync("run-1", 2);
		await sync("run-2", 3);
		expect(flags()).toEqual([
			["run-1", true],
			["run-2", undefined],
		]);
		// The public list of recent runs has only the second one.
		const { sessions } = (await (await request("/api/renown/runs")).json()) as {
			sessions: { id: string }[];
		};
		expect(sessions.map((run) => run.id)).toEqual([
			`run-2-${defaultPayload.steamId}`,
		]);
	});

	test("rejects incomplete Mission runs and keeps the best wave and fastest session records", async () => {
		const incomplete = await postJson(
			"/api/renown/server-sync",
			makePayload({ run: { ...defaultRun, completed: true, wave: 7 } }),
			{ authorization: `Bearer ${syncToken}` }
		);
		expect(incomplete.status).toBe(400);
		expect(await incomplete.json()).toEqual({
			error: "A completed Mission must report all of its waves",
		});

		const firstCompletion = await postJson(
			"/api/renown/server-sync",
			makePayload({
				run: { ...defaultRun, completed: true, durationSeconds: 480, wave: 8 },
			}),
			{ authorization: `Bearer ${syncToken}` }
		);
		expect(firstCompletion.status).toBe(202);

		const slowerCompletion = await postJson(
			"/api/renown/server-sync",
			makePayload({
				run: { ...defaultRun, completed: true, durationSeconds: 600, wave: 8 },
				sequence: 2,
			}),
			{ authorization: `Bearer ${syncToken}` }
		);
		expect(slowerCompletion.status).toBe(202);

		const fasterCompletion = await postJson(
			"/api/renown/server-sync",
			makePayload({
				run: { ...defaultRun, completed: true, durationSeconds: 300, wave: 8 },
				sequence: 3,
			}),
			{ authorization: `Bearer ${syncToken}` }
		);
		expect(fasterCompletion.status).toBe(202);

		const waveEntry = findLeaderboardEntry("wave");
		const missionEntry = findLeaderboardEntry("mission");
		expect(waveEntry).toMatchObject({ unit: "waves", value: 8 });
		expect(missionEntry).toMatchObject({ unit: "seconds", value: 300 });

		const leaderboardResponse = await request(
			"/api/renown/leaderboards?scope=mission&map=mvm_rottenburg&mode=rift"
		);
		expect(leaderboardResponse.status).toBe(200);
		const leaderboard = leaderboardResponseSchema.parse(
			await leaderboardResponse.json()
		);
		expect(leaderboard.entries).toHaveLength(1);
		expect(leaderboard.entries[0]).toEqual({
			// First place stands on the podium; no class is known yet.
			classId: null,
			// No country set or read from Steam.
			country: null,
			displayName: "Steam 000000",
			mapId: "mvm_rottenburg",
			mode: "rift",
			rank: 1,
			steamId: defaultPayload.steamId,
			unit: "seconds",
			value: 300,
		});
	});

	test("the wave board lists Expeditions, a mission only when its mode is asked", async () => {
		const row = (steamId: string, mode: string, value: number) => ({
			displayName: steamId,
			mapId: "mvm_rottenburg",
			mode,
			scope: "wave",
			steamId,
			unit: "waves",
			updatedAt: new Date(),
			value,
		});
		database.seed("renown_leaderboard_entries", [
			row("76561198000000101", "rift", 8),
			row("76561198000000102", "expedition", 5),
		]);
		const listed = async (query: string) => {
			const response = await request(`/api/renown/leaderboards?${query}`);
			expect(response.status).toBe(200);
			const { entries } = (await response.json()) as {
				entries: { mode: string; rank: number; value: number }[];
			};
			return entries.map(({ mode, rank, value }) => [rank, mode, value]);
		};
		expect(await listed("scope=wave")).toEqual([[1, "expedition", 5]]);
		expect(await listed("scope=wave&mode=rift")).toEqual([[1, "rift", 8]]);
	});

	test("gives the top three of a leaderboard their Steam ID and class for the podium", async () => {
		const at = (minutes: number) =>
			new Date(Date.UTC(2026, 10, 30, 0, minutes));
		const career = (steamId: string, displayName: string, value: number) => ({
			displayName,
			mapId: "global",
			mode: "global",
			scope: "career",
			steamId,
			unit: "level",
			updatedAt: at(0),
			value,
		});
		database.seed("renown_leaderboard_entries", [
			career("76561198000000101", "First", 90),
			career("76561198000000102", "Second", 80),
			// An old row with no usable Steam ID still ranks, with no look.
			career("not-a-steam-id", "Third", 70),
			career("76561198000000104", "Fourth", 60),
		]);
		database.seed("renown_player_classes", [
			// Picked on the site after the last game: the pick shows.
			{
				_id: "76561198000000101",
				picked: { at: at(30), classId: "medic" },
				played: { at: at(10), classId: "heavy" },
			},
			{ _id: "76561198000000102", played: { at: at(5), classId: "spy" } },
			// Off the podium: no class is read or sent.
			{ _id: "76561198000000104", played: { at: at(5), classId: "pyro" } },
		]);

		const response = await request("/api/renown/leaderboards?scope=career");
		expect(response.status).toBe(200);
		// Career rows have no map or mode, so the mission-board schema does
		// not fit them.
		const { entries } = (await response.json()) as {
			entries: {
				classId?: string | null;
				displayName: string;
				rank: number;
				steamId?: string;
			}[];
		};
		expect(
			entries.map((entry) => [
				entry.rank,
				entry.displayName,
				entry.steamId,
				entry.classId,
			])
		).toEqual([
			[1, "First", "76561198000000101", "medic"],
			[2, "Second", "76561198000000102", "spy"],
			[3, "Third", undefined, null],
			[4, "Fourth", "76561198000000104", undefined],
		]);
	});
});
