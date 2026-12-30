import { beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { AOT_ROUTES, CONTRACTS, MVM_MISSIONS } from "@renown/game-data";

import {
	database,
	downCollections,
	postJson,
	request,
	setSession,
	syncToken,
	testEnv,
	useRenownRoutes,
} from "./renown-routes-harness";

useRenownRoutes();

describe("Live match board", () => {
	const you = "76561198000000011";
	const squadmate = "76561198000000012";
	const headers = { authorization: `Bearer ${syncToken}` };
	const mission = (() => {
		const first = MVM_MISSIONS[0];
		if (!first) {
			throw new Error("The mission list is empty");
		}
		return first;
	})();
	const contractId = CONTRACTS[0]?.id ?? "";

	function merc(
		uid: number,
		steamId: string,
		overrides: Record<string, unknown> = {}
	) {
		return {
			alive: true,
			bot: false,
			classId: "medic",
			contracts: [
				{ id: contractId, progress: 47, startProgress: 42 },
				{ id: "not-a-real-contract", progress: 3, startProgress: 0 },
			],
			credits: 400,
			damage: 1200,
			healing: 9000,
			name: `Merc ${uid}`,
			seasonLevel: 18,
			steamId,
			support: 300,
			tankDamage: 0,
			uid,
			xpEarned: 850,
			...overrides,
		};
	}

	function report(overrides: Record<string, unknown> = {}) {
		return {
			connectAddress: "203.0.113.10:27015",
			ducksEarned: 0,
			label: "Expeditions 01",
			map: mission.mapId,
			maxPlayers: 6,
			missionId: mission.id,
			mode: "rift",
			phase: "wave",
			players: [
				merc(3, you),
				merc(4, squadmate, {
					classId: "heavy",
					contracts: [{ id: contractId, progress: 9, startProgress: 1 }],
					xpEarned: 120,
				}),
				merc(5, "", {
					bot: true,
					classId: "engineer",
					contracts: undefined,
					name: "Bot Engie",
					seasonLevel: undefined,
					steamId: undefined,
					xpEarned: undefined,
				}),
			],
			playlistId: "missions",
			robotsLeft: 14,
			robotsTotal: 30,
			runId: "run-1",
			serverId: "expeditions-01",
			startedAt: new Date(Date.now() - 60_000).toISOString(),
			syncedAt: new Date().toISOString(),
			wave: 3,
			waveStars: [3, 2],
			waves: 6,
			...overrides,
		};
	}

	async function signedIn(userId: string, steamId: string) {
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId },
		]);
		setSession({ user: { id: userId, name: "Example Merc" } });
	}

	async function readLive() {
		const response = await request("/api/renown/live");
		return {
			body: (await response.json()) as {
				match: Record<string, unknown> | null;
			},
			response,
		};
	}

	beforeEach(() => {
		database.clear();
		downCollections.clear();
		setSession(null);
		setSystemTime();
	});

	test("a closed Renown hands out no link to bring friends into a match", async () => {
		await postJson("/api/renown/server-live", report(), headers);
		await signedIn("merc-1", you);
		expect((await readLive()).body.match?.connectAddress).toBe(
			"203.0.113.10:27015"
		);
		testEnv.RENOWN_PLAY = "closed";
		try {
			const closed = (await readLive()).body.match;
			expect(closed?.serverId).toBe("expeditions-01");
			expect(closed?.connectAddress).toBeNull();
			expect(closed?.serverTime).toBeString();
			setSession({
				user: { id: "merc-1", name: "Example Admin", role: "admin" },
			});
			expect((await readLive()).body.match?.connectAddress).toBe(
				"203.0.113.10:27015"
			);
		} finally {
			testEnv.RENOWN_PLAY = "open";
		}
	});

	test("a game server needs the sync token and a known server ID", async () => {
		expect((await postJson("/api/renown/server-live", report())).status).toBe(
			503
		);
		expect(
			(
				await postJson(
					"/api/renown/server-live",
					report({ serverId: "unknown-01" }),
					headers
				)
			).status
		).toBe(403);
		expect(
			(
				await postJson(
					"/api/renown/server-live",
					report({ players: [{ uid: 1 }] }),
					headers
				)
			).status
		).toBe(400);
		expect(
			(
				await postJson(
					"/api/renown/server-live",
					report({
						syncedAt: new Date(Date.now() - 600_000).toISOString(),
					}),
					headers
				)
			).status
		).toBe(409);
		expect(database.documents("renown_live_matches")).toHaveLength(0);
	});

	test("a player sees the squad and only their own contracts and XP", async () => {
		expect(
			(await postJson("/api/renown/server-live", report(), headers)).status
		).toBe(202);
		await signedIn("merc-live-1", you);
		const { body, response } = await readLive();
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toContain("no-store");
		const match = body.match;
		expect(match).not.toBeNull();
		expect(match?.serverId).toBe("expeditions-01");
		expect(match?.missionTitle).toBe(mission.name);
		expect(match?.difficulty).toBe(mission.difficulty);
		expect(match?.robotsLeft).toBe(14);
		expect(match?.waves).toBe(6);
		expect(match?.xpEarned).toBe(850);
		// Contracts the season does not know are dropped.
		expect(match?.contracts).toEqual([
			{ id: contractId, progress: 47, startProgress: 42 },
		]);
		const players = match?.players as Array<Record<string, unknown>>;
		expect(players.map((player) => player.classId)).toEqual([
			"medic",
			"heavy",
			"engineer",
		]);
		expect(players.filter((player) => player.isYou)).toHaveLength(1);
		expect(players[0]?.isYou).toBe(true);
		// No Steam IDs and no other merc's contracts or XP leave the API.
		const text = JSON.stringify(body);
		expect(text).not.toContain(you);
		expect(text).not.toContain(squadmate);
		expect(text).not.toContain("not-a-real-contract");
		expect(text).not.toContain('"progress":9');
	});

	test("the full scoreboard carries what the game server reports", async () => {
		await postJson(
			"/api/renown/server-live",
			report({
				players: [
					merc(3, you, {
						assists: 7,
						deaths: 1,
						kills: 12,
						ping: 48,
						score: 40,
					}),
					merc(4, squadmate),
					merc(5, "", {
						bot: true,
						name: "Bot Engie",
						ping: 5,
						steamId: undefined,
					}),
				],
			}),
			headers
		);
		await signedIn("merc-live-1", you);
		const players = (await readLive()).body.match?.players as Array<
			Record<string, unknown>
		>;
		expect(players[0]).toMatchObject({
			assists: 7,
			bot: false,
			deaths: 1,
			kills: 12,
			ping: 48,
			score: 40,
		});
		// A server before the full board leaves them out: no number is made up.
		expect(players[1]).toMatchObject({
			assists: null,
			deaths: null,
			kills: null,
			ping: null,
			score: null,
		});
		// A bot has no ping of its own.
		expect(players[2]).toMatchObject({ bot: true, ping: null });
		const bad = report({ players: [merc(3, you, { kills: -1 })] });
		expect(
			(await postJson("/api/renown/server-live", bad, headers)).status
		).toBe(400);
	});

	test("an Attack on Teufort match is named by its route, or as Attack on Teufort", async () => {
		const route = AOT_ROUTES[0];
		if (!route) {
			throw new Error("The AOT route list is empty");
		}
		await signedIn("merc-live-aot", you);
		const aot = {
			map: route.mapId,
			mode: "aot",
			playlistId: undefined,
		};
		await postJson(
			"/api/renown/server-live",
			report({ ...aot, missionId: route.popfile }),
			headers
		);
		let match = (await readLive()).body.match;
		expect(match?.missionTitle).toBe(route.label);
		expect(match?.difficulty).toBe(route.difficulty);

		await postJson(
			"/api/renown/server-live",
			report({
				...aot,
				missionId: "",
				syncedAt: new Date(Date.now() + 1000).toISOString(),
			}),
			headers
		);
		match = (await readLive()).body.match;
		expect(match?.missionTitle).toBe("Attack on Teufort");
		expect(match?.difficulty).toBeNull();
	});

	test("a squadmate reads the same match with their own contracts", async () => {
		await postJson("/api/renown/server-live", report(), headers);
		await signedIn("merc-live-2", squadmate);
		const { body } = await readLive();
		expect(body.match?.xpEarned).toBe(120);
		expect(body.match?.contracts).toEqual([
			{ id: contractId, progress: 9, startProgress: 1 },
		]);
		const players = body.match?.players as Array<Record<string, unknown>>;
		expect(players[1]?.isYou).toBe(true);
	});

	test("no match for a guest, a player not on a server, or a stale report", async () => {
		await postJson("/api/renown/server-live", report(), headers);
		expect((await request("/api/renown/live")).status).toBe(401);

		await signedIn("merc-live-3", "76561198000000013");
		expect((await readLive()).body.match).toBeNull();

		await signedIn("merc-live-1", you);
		setSystemTime(new Date(Date.now() + 121_000));
		expect((await readLive()).body.match).toBeNull();
	});

	test("an older report never replaces a newer one", async () => {
		await postJson("/api/renown/server-live", report({ wave: 4 }), headers);
		const older = await postJson(
			"/api/renown/server-live",
			report({
				syncedAt: new Date(Date.now() - 10_000).toISOString(),
				wave: 2,
			}),
			headers
		);
		expect(older.status).toBe(409);
		await signedIn("merc-live-1", you);
		expect((await readLive()).body.match?.wave).toBe(4);
	});

	test("a win drops the robot count, and the last merc leaving ends the match", async () => {
		await postJson("/api/renown/server-live", report(), headers);
		const won = report({ phase: "won" });
		delete (won as Record<string, unknown>).robotsLeft;
		delete (won as Record<string, unknown>).robotsTotal;
		await postJson("/api/renown/server-live", won, headers);
		await signedIn("merc-live-1", you);
		const after = (await readLive()).body.match;
		expect(after?.phase).toBe("won");
		expect(after?.robotsLeft).toBeNull();

		await postJson("/api/renown/server-live", report({ players: [] }), headers);
		expect((await readLive()).body.match).toBeNull();
		expect(database.documents("renown_live_matches")).toHaveLength(0);
	});

	test("a match without extraction reports none and no haul", async () => {
		await postJson("/api/renown/server-live", report(), headers);
		await signedIn("merc-live-1", you);
		const match = (await readLive()).body.match;
		expect(match?.extraction).toBeNull();
		expect(match?.haul).toBe(0);
	});

	test("an Expedition shows each merc their own haul and the way out", async () => {
		const closesAt = new Date(Date.now() + 40_000).toISOString();
		const expedition = (extraction: Record<string, unknown>) =>
			report({
				extraction,
				mode: "expedition",
				players: [
					merc(3, you, { haul: 1240 }),
					merc(4, squadmate, { haul: 5577 }),
				],
				playlistId: "expeditions",
				waves: undefined,
			});
		expect(
			(
				await postJson(
					"/api/renown/server-live",
					expedition({ closesAt, inWaves: 0, open: true }),
					headers
				)
			).status
		).toBe(202);

		await signedIn("merc-live-1", you);
		const mine = await readLive();
		expect(mine.body.match?.haul).toBe(1240);
		expect(mine.body.match?.extraction).toEqual({
			closesAt,
			inWaves: 0,
			open: true,
		});
		// A squadmate's haul is theirs alone.
		const text = JSON.stringify(mine.body);
		expect(text).not.toContain("5577");

		await signedIn("merc-live-2", squadmate);
		const theirs = await readLive();
		expect(theirs.body.match?.haul).toBe(5577);

		// Closed again: the countdown is gone and the wave count is back.
		setSystemTime(new Date(Date.now() + 5000));
		await postJson(
			"/api/renown/server-live",
			expedition({ inWaves: 3, open: false }),
			headers
		);
		expect((await readLive()).body.match?.extraction).toEqual({
			closesAt: null,
			inWaves: 3,
			open: false,
		});

		// Called in: it opens when the next wave starts.
		setSystemTime(new Date(Date.now() + 5000));
		await postJson(
			"/api/renown/server-live",
			expedition({ inWaves: 0, open: false }),
			headers
		);
		expect((await readLive()).body.match?.extraction).toEqual({
			closesAt: null,
			inWaves: 0,
			open: false,
		});
	});

	test("between waves the board says who is ready and when the next wave starts", async () => {
		const waveStartsAt = new Date(Date.now() + 8000).toISOString();
		const mercs = [
			merc(3, you, { ready: true }),
			merc(4, squadmate, { ready: false }),
			// A bot never readies up, and one still joining has not yet.
			merc(5, "", {
				bot: true,
				contracts: undefined,
				ready: true,
				steamId: undefined,
			}),
			merc(6, "76561198000000013", { ready: true, team: "spectator" }),
			// An older plugin says nothing.
			merc(7, "76561198000000014"),
		];
		await signedIn("merc-1", you);
		await postJson(
			"/api/renown/server-live",
			report({ phase: "setup", players: mercs, waveStartsAt }),
			headers
		);
		const waiting = (await readLive()).body.match;
		expect(waiting?.waveStartsAt).toBe(waveStartsAt);
		const mustering = waiting?.players as { ready: unknown }[] | undefined;
		const states = [true, false, null, null, null];
		expect(mustering?.map((row) => row.ready)).toEqual(states);

		// The wave runs: what was said before it is over.
		setSystemTime(new Date(Date.now() + 9000));
		await postJson(
			"/api/renown/server-live",
			report({ players: mercs, waveStartsAt }),
			headers
		);
		const fighting = (await readLive()).body.match;
		expect(fighting?.waveStartsAt).toBeNull();
		const inWave = fighting?.players as { ready: unknown }[] | undefined;
		expect(inWave?.some((row) => row.ready)).toBe(false);
	});

	test("a malformed ready state or countdown is refused", async () => {
		for (const bad of [
			report({ phase: "setup", waveStartsAt: "soon" }),
			report({ phase: "setup", players: [merc(3, you, { ready: "yes" })] }),
		]) {
			expect(
				(await postJson("/api/renown/server-live", bad, headers)).status
			).toBe(400);
		}
	});

	test("a malformed extraction or haul is refused", async () => {
		for (const bad of [
			report({ extraction: { inWaves: -1, open: false } }),
			report({ extraction: { inWaves: 2, open: false, reward: 9 } }),
			report({ extraction: { closesAt: "soon", inWaves: 0, open: true } }),
			report({ players: [merc(3, you, { haul: -5 })] }),
			report({ players: [merc(3, you, { haul: 1.5 })] }),
		]) {
			expect(
				(await postJson("/api/renown/server-live", bad, headers)).status
			).toBe(400);
		}
		expect(database.documents("renown_live_matches")).toHaveLength(0);
	});
});
