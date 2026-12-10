import { beforeEach, describe, expect, test } from "bun:test";
import {
	LIVE_RADAR_EVENT,
	MVM_MISSIONS,
	parseLiveRadar,
} from "@renown/game-data";

import { type BusEvent, eventBus } from "./events";
import {
	database,
	downCollections,
	postJson,
	request,
	setSession,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";
import { clearRadars } from "./routes/live-radar";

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
