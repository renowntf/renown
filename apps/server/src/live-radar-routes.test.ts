import { beforeEach, describe, expect, test } from "bun:test";
import {
	LIVE_RADAR_EVENT,
	MVM_MISSIONS,
	parseLiveRadar,
	WATCH_DELAY_MS,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { type BusEvent, eventBus } from "./events";
import { resolveTopics } from "./events/access";
import {
	database,
	downCollections,
	postJson,
	request,
	setSession,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";
import {
	clearRadars,
	delayedRadarOf,
	pumpWatch,
	RADAR_BURST,
} from "./routes/live-radar";

useRenownRoutes();

// The live radar: where the mercs stand, pushed on the match's topic only
// when it changed. Example data only.

describe("Live radar", () => {
	const you = "76561198000000021";
	const headers = { authorization: `Bearer ${syncToken}` };
	const serverId = "expeditions-01";
	const topic = `live:${serverId}`;
	const mapId = MVM_MISSIONS[0]?.mapId ?? "mvm_mannworks";
	const otherMap = mapId === "mvm_bigrock" ? "mvm_decoy" : "mvm_bigrock";

	function liveReport(players: number) {
		const merc = (uid: number, steamId: string) => ({
			alive: true,
			bot: false,
			classId: "soldier",
			credits: 0,
			damage: 0,
			healing: 0,
			name: `Merc ${uid}`,
			steamId,
			support: 0,
			tankDamage: 0,
			uid,
		});
		return {
			connectAddress: "203.0.113.10:27015",
			ducksEarned: 0,
			label: "Expeditions 01",
			map: mapId,
			maxPlayers: 6,
			missionId: MVM_MISSIONS[0]?.id ?? "",
			mode: "rift",
			phase: "wave",
			players: players > 0 ? [merc(3, you)] : [],
			runId: "run-1",
			serverId,
			startedAt: new Date(Date.now() - 60_000).toISOString(),
			syncedAt: new Date().toISOString(),
			wave: 1,
			waveStars: [],
		};
	}

	function radar(x: number, overrides: Record<string, unknown> = {}) {
		return {
			map: mapId,
			players: [
				{ alive: true, classId: "soldier", uid: 3, x, y: -220, yaw: 90 },
				{ alive: false, uid: 4, x: 10, y: 20, yaw: -45 },
			],
			serverId,
			...overrides,
		};
	}

	function follow(): { events: BusEvent[]; stop: () => void } {
		const events: BusEvent[] = [];
		const subscription = eventBus().subscribe([topic], (event) => {
			events.push(event);
		});
		return { events, stop: () => subscription.unsubscribe() };
	}

	beforeEach(() => {
		database.clear();
		downCollections.clear();
		setSession(null);
		clearRadars();
	});

	test("a game server needs the sync token, a known server and a whole report", async () => {
		const path = "/api/renown/server-live/radar";
		expect((await postJson(path, radar(1))).status).toBe(503);
		expect(
			(await postJson(path, radar(1, { serverId: "unknown-01" }), headers))
				.status
		).toBe(403);
		expect(
			(await postJson(path, radar(1, { players: [{ uid: 3 }] }), headers))
				.status
		).toBe(400);
		expect(
			(await postJson(path, radar(1, { name: "Merc 3" }), headers)).status
		).toBe(400);
	});

	test("a report goes out on the match topic once, and only when it changed", async () => {
		const { events, stop } = follow();
		try {
			const first = await postJson(
				"/api/renown/server-live/radar",
				radar(100),
				headers
			);
			expect(first.status).toBe(200);
			expect(await first.json()).toEqual({ watched: true });
			await postJson("/api/renown/server-live/radar", radar(100), headers);
			await postJson("/api/renown/server-live/radar", radar(164), headers);
			expect(events.map((event) => event.type)).toEqual([
				LIVE_RADAR_EVENT,
				LIVE_RADAR_EVENT,
			]);
			const pushed = parseLiveRadar(events[1]?.data);
			expect(pushed?.mapId).toBe(mapId);
			expect(pushed?.players).toEqual([
				{ alive: true, classId: "soldier", id: "3", x: 164, y: -220, yaw: 90 },
				{ alive: false, classId: null, id: "4", x: 10, y: 20, yaw: -45 },
			]);
			// Nothing but the radar: no names, no Steam IDs.
			expect(Object.keys(events[1]?.data as object).sort()).toEqual([
				"at",
				"mapId",
				"players",
			]);
		} finally {
			stop();
		}
	});

	test("the server is told to stop sending once nobody watches", async () => {
		const answer = await postJson(
			"/api/renown/server-live/radar",
			radar(1),
			headers
		);
		expect(await answer.json()).toEqual({ watched: false });
		const quiet = await postJson(
			"/api/renown/server-live",
			liveReport(1),
			headers
		);
		expect(await quiet.json()).toEqual({ accepted: true, radar: false });
		const { stop } = follow();
		try {
			const watched = await postJson(
				"/api/renown/server-live",
				liveReport(1),
				headers
			);
			expect(await watched.json()).toEqual({ accepted: true, radar: true });
		} finally {
			stop();
		}
	});

	test("the board's first view has the last radar, until the match ends", async () => {
		await postJson("/api/renown/server-live", liveReport(1), headers);
		await postJson("/api/renown/server-live/radar", radar(512), headers);
		database.seed("account", [
			{ accountId: you, providerId: "steam", userId: "merc-radar-1" },
		]);
		setSession({ user: { id: "merc-radar-1", name: "Example Merc" } });
		const read = async () =>
			(
				(await (await request("/api/renown/live")).json()) as {
					match: { radar?: unknown } | null;
				}
			).match;
		const shown = parseLiveRadar((await read())?.radar);
		expect(shown?.players[0]?.x).toBe(512);
		// A radar from another map is never drawn over this one.
		await postJson(
			"/api/renown/server-live/radar",
			radar(512, { map: otherMap }),
			headers
		);
		expect((await read())?.radar).toBeNull();
		await postJson("/api/renown/server-live/radar", radar(600), headers);
		await postJson("/api/renown/server-live", liveReport(0), headers);
		await postJson("/api/renown/server-live", liveReport(1), headers);
		expect((await read())?.radar).toBeNull();
	});
});

// The radar of the whole match, on the public watch page 15 seconds late.
// Example data only.

describe("Live radar: the horde, the delay and who may follow", () => {
	const headers = { authorization: `Bearer ${syncToken}` };
	const serverId = "expeditions-01";
	const mapId = MVM_MISSIONS[0]?.mapId ?? "mvm_mannworks";
	const merc = "76561198000000031";
	const path = "/api/renown/server-live/radar";

	function liveReport() {
		return {
			connectAddress: "203.0.113.10:27015",
			ducksEarned: 0,
			label: "Expeditions 01",
			map: mapId,
			maxPlayers: 6,
			missionId: MVM_MISSIONS[0]?.id ?? "",
			mode: "rift",
			phase: "wave",
			players: [
				{
					alive: true,
					bot: false,
					classId: "medic",
					credits: 0,
					damage: 0,
					healing: 0,
					name: "Merc 3",
					steamId: merc,
					support: 0,
					tankDamage: 0,
					uid: 3,
				},
			],
			runId: "run-1",
			serverId,
			startedAt: new Date(Date.now() - 60_000).toISOString(),
			syncedAt: new Date().toISOString(),
			wave: 2,
			waveStars: [3],
		};
	}

	function radar(x: number, overrides: Record<string, unknown> = {}) {
		return {
			map: mapId,
			players: [
				{
					alive: true,
					classId: "medic",
					team: "red",
					uid: 3,
					x,
					y: 40,
					yaw: 0,
				},
			],
			serverId,
			...overrides,
		};
	}

	function follow(topic: string): { events: BusEvent[]; stop: () => void } {
		const events: BusEvent[] = [];
		const subscription = eventBus().subscribe([topic], (event) => {
			events.push(event);
		});
		return { events, stop: () => subscription.unsubscribe() };
	}

	beforeEach(() => {
		database.clear();
		downCollections.clear();
		setSession(null);
		clearRadars();
	});

	test("a newer game server adds robots, giants, Tanks, the bomb, the hatch and the wave", async () => {
		const live = follow(`live:${serverId}`);
		try {
			const sent = await postJson(
				path,
				radar(10, {
					bomb: { carrier: 41, x: 300, y: 310 },
					hatch: { x: -900, y: 1200 },
					robots: [
						{
							classId: "heavy",
							giant: true,
							icon: "heavy_gru",
							uid: 41,
							x: 300,
							y: 310,
							yaw: 180,
						},
						{ giant: false, uid: 42, x: 500, y: 0, yaw: 90 },
					],
					tanks: [{ health: 625, id: 77, x: 0, y: 900 }],
					wave: 3,
				}),
				headers
			);
			expect(sent.status).toBe(200);
			const first = parseLiveRadar(live.events[0]?.data);
			expect(first?.players).toEqual([
				{
					alive: true,
					classId: "medic",
					id: "3",
					team: "red",
					x: 10,
					y: 40,
					yaw: 0,
				},
			]);
			expect(first?.robots).toEqual([
				{
					classId: "heavy",
					giant: true,
					icon: "heavy_gru",
					id: "41",
					x: 300,
					y: 310,
					yaw: 180,
				},
				{ classId: null, giant: false, id: "42", x: 500, y: 0, yaw: 90 },
			]);
			expect(first?.tanks).toEqual([{ health: 0.625, id: "77", x: 0, y: 900 }]);
			expect(first?.bomb).toEqual({ carrierId: "41", x: 300, y: 310 });
			expect(first?.hatch).toEqual({ x: -900, y: 1200 });
			expect(first?.wave).toBe(3);
			// The hatch is sent once a map and stays on every later frame;
			// a bomb on the ground has no carrier.
			await postJson(
				path,
				radar(200, { bomb: { x: 50, y: 60 }, robots: [], tanks: [] }),
				headers
			);
			const second = parseLiveRadar(live.events[1]?.data);
			expect(second?.hatch).toEqual({ x: -900, y: 1200 });
			expect(second?.bomb).toEqual({ carrierId: null, x: 50, y: 60 });
			expect(second?.robots).toEqual([]);
			// Bad horde data is refused whole.
			expect(
				(
					await postJson(
						path,
						radar(1, { tanks: [{ health: 2000, id: 1, x: 0, y: 0 }] }),
						headers
					)
				).status
			).toBe(400);
			expect(
				(
					await postJson(
						path,
						radar(1, { robots: [{ uid: 5, x: 0, y: 0, yaw: 0 }] }),
						headers
					)
				).status
			).toBe(400);
			// An icon is a file name, nothing else.
			expect(
				(
					await postJson(
						path,
						radar(1, {
							robots: [
								{ giant: false, icon: "../Heavy", uid: 5, x: 0, y: 0, yaw: 0 },
							],
						}),
						headers
					)
				).status
			).toBe(400);
		} finally {
			live.stop();
		}
	});

	test("a server that sends too fast is answered but not pushed", async () => {
		const live = follow(`live:${serverId}`);
		try {
			const answers: number[] = [];
			for (let index = 0; index < 20; index += 1) {
				// biome-ignore lint/performance/noAwaitInLoops: each report follows the last
				const answer = await postJson(path, radar(index * 100), headers);
				answers.push(answer.status);
				expect(await answer.json()).toEqual({ watched: true });
			}
			expect(answers.every((status) => status === 200)).toBe(true);
			expect(live.events.length).toBeGreaterThanOrEqual(RADAR_BURST);
			expect(live.events.length).toBeLessThan(20);
		} finally {
			live.stop();
		}
	});

	test("a public match reaches the watch topic 15 seconds late, never sooner", async () => {
		await postJson("/api/renown/server-live", liveReport(), headers);
		const watch = follow(`watch:${serverId}`);
		try {
			const answer = await postJson(path, radar(64), headers);
			// Somebody on the watch page counts as watching.
			expect(await answer.json()).toEqual({ watched: true });
			const now = Date.now();
			pumpWatch(now);
			pumpWatch(now + WATCH_DELAY_MS - 1000);
			expect(watch.events).toHaveLength(0);
			expect(delayedRadarOf(serverId, mapId, now)).toBeNull();
			pumpWatch(now + WATCH_DELAY_MS + 100);
			expect(watch.events.map((event) => event.type)).toEqual([
				LIVE_RADAR_EVENT,
			]);
			expect(parseLiveRadar(watch.events[0]?.data)?.players[0]?.x).toBe(64);
			// Each frame goes out once.
			pumpWatch(now + WATCH_DELAY_MS + 2000);
			expect(watch.events).toHaveLength(1);
			expect(
				delayedRadarOf(serverId, mapId, now + WATCH_DELAY_MS + 100)?.players[0]
					?.x
			).toBe(64);
		} finally {
			watch.stop();
		}
	});

	test("a private match never reaches the watch topic", async () => {
		database.seed("renown_server_access", [
			{ _id: serverId, allow: [merc], private: true },
		]);
		await postJson("/api/renown/server-live", liveReport(), headers);
		const watch = follow(`watch:${serverId}`);
		try {
			const answer = await postJson(path, radar(64), headers);
			// The watch page does not count for a private server.
			expect(await answer.json()).toEqual({ watched: false });
			pumpWatch(Date.now() + WATCH_DELAY_MS * 2);
			expect(watch.events).toHaveLength(0);
			expect(
				delayedRadarOf(serverId, mapId, Date.now() + WATCH_DELAY_MS * 2)
			).toBeNull();
		} finally {
			watch.stop();
		}
	});

	test("only the mercs in the match may follow its real-time topic", async () => {
		await postJson("/api/renown/server-live", liveReport(), headers);
		const db = database as unknown as Db;
		const topic = `live:${serverId}`;
		// Anybody else's stream just goes without it: the same stream carries
		// the chat, so the topic is left out instead of the stream refused.
		expect(await resolveTopics(db, [topic, "chat"], undefined)).toEqual(
			new Map([["chat", "chat"]])
		);
		expect(
			await resolveTopics(db, [topic, "chat"], "76561198000000032")
		).toEqual(new Map([["chat", "chat"]]));
		// A party topic still refuses a stranger.
		expect(await resolveTopics(db, ["party:p1"], "76561198000000032")).toEqual({
			error: "Not a member of party:p1",
			status: 403,
		});
		expect(await resolveTopics(db, [topic], merc)).toEqual(
			new Map([[topic, topic]])
		);
		// Anybody may follow the delayed one.
		const watch = `watch:${serverId}`;
		expect(await resolveTopics(db, [watch], undefined)).toEqual(
			new Map([[watch, watch]])
		);
	});
});
