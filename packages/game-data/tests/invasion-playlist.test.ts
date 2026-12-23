import { describe, expect, test } from "bun:test";

import {
	ALWAYS_TRACKED_CONTRACTS,
	AOT_MISSION_ROUTES,
	AOT_POOL_ROUTES,
	AOT_ROUTES,
	ATTACK_ROUTES,
	getPlaylistNextMap,
	getPlaylistState,
	INVASION_CONTRACTS,
	INVASION_DAILY_MISSIONS,
	INVASION_EVENTS,
	INVASION_PLAYLIST,
	invasionRoutes,
	isPlaylistId,
	playlistById,
	playlistOf,
	ROBOT_CONTRACT_FILTER_FIELDS,
	ROBOT_DESTROYED_EVENT,
	SUPPORTED_RENOWN_EVENTS,
} from "../src/index";

// Tuesday 1 Dec 2026 after 5 pm SGT, and the next day's window.
const DAY = new Date(Date.UTC(2026, 11, 1, 12, 0));
const NEXT_DAY = new Date(Date.UTC(2026, 11, 2, 12, 0));
const ROUTES = new Map(ATTACK_ROUTES.map((route) => [route.id, route]));
const ids = (routes: readonly { id: string }[]) =>
	routes.map((route) => route.id);

describe("Invasion playlist", () => {
	test("is a daily playlist of Attack on Teufort's Attack side", () => {
		expect(isPlaylistId("invasion")).toBe(true);
		const playlist = playlistById("invasion");
		expect(playlist).toBe(INVASION_PLAYLIST);
		expect(playlist).toMatchObject({
			accent: "cyan",
			cadence: "daily",
			label: "Invasion",
			maxPlayers: 6,
			minPlayers: 1,
			mode: "rift",
			objective: "none",
			tagline: "Play BLU. Take the map from the robots.",
			xpMultiplier: 1.25,
		});
	});

	test("Attack routes are offered", () => {
		expect(ATTACK_ROUTES.length).toBeGreaterThanOrEqual(
			INVASION_DAILY_MISSIONS
		);
		for (const route of ATTACK_ROUTES) {
			expect(route.side).toBe("attack");
			expect(ids(AOT_MISSION_ROUTES)).toContain(route.id);
		}
	});

	test("a payload map comes up on Attack", () => {
		const payload = ATTACK_ROUTES.filter((route) =>
			route.mapId.startsWith("pl_")
		);
		expect(payload.map((route) => route.mapId)).toContain("pl_upward");
		// 24 Dec 2026: Upward is one of the day's three missions.
		const day = new Date(Date.UTC(2026, 11, 24, 12, 0));
		const { entries } = getPlaylistState("invasion", day).current;
		const upward = entries.find((entry) => entry.mapId === "pl_upward");
		expect(upward).toMatchObject({ aotSide: "attack" });
	});

	// Attack on Teufort 1.5.6 and 1.5.7 crash the server there at a round win.
	test("Orange Transport is on no AOT route", () => {
		for (const route of [...AOT_MISSION_ROUTES, ...AOT_POOL_ROUTES]) {
			expect(route.mapId).not.toContain("orange_transport");
		}
	});

	test("runs three Attack missions on three maps as AOT entries", () => {
		const state = getPlaylistState("invasion", DAY);
		const entries = state.current.entries;
		expect(entries).toHaveLength(INVASION_DAILY_MISSIONS);
		expect(new Set(entries.map((entry) => entry.mapId)).size).toBe(
			entries.length
		);
		for (const entry of entries) {
			const route = ROUTES.get(entry.aotRouteId ?? "");
			expect(route).toBeDefined();
			expect(entry).toMatchObject({
				aotSide: "attack",
				difficulty: null,
				mapId: route?.mapId,
				mode: "rift",
				objective: "none",
				popfile: route?.popfile,
				startWave: 1,
			});
			expect(entry.id).toBe(`invasion:${entry.popfile}+attack`);
		}
		// The day's own picks, with no modifiers and no Big Squad.
		expect(state.current.modifiers).toEqual([]);
		// The same day as Expeditions.
		expect(state.current.startsAt).toBe(
			getPlaylistState("expeditions", DAY).current.startsAt
		);
		expect(state.next.startsAt).toBe(state.current.endsAt);
	});

	test("draws the same day the same way and a new day anew", () => {
		const first = ids(invasionRoutes(100, ATTACK_ROUTES));
		expect(ids(invasionRoutes(100, ATTACK_ROUTES))).toEqual(first);
		const days = new Set(
			Array.from({ length: 6 }, (_, day) =>
				ids(invasionRoutes(day, ATTACK_ROUTES)).join(",")
			)
		);
		expect(days.size).toBeGreaterThan(1);
		const later = getPlaylistState("invasion", NEXT_DAY).current.entries;
		expect(later.length).toBe(INVASION_DAILY_MISSIONS);
	});

	test("keeps to the Attack routes it is given, every one when given none", () => {
		const two = ATTACK_ROUTES.slice(0, 2);
		expect(ids(invasionRoutes(7, two)).sort()).toEqual(ids(two).sort());
		const defend = AOT_ROUTES.filter((route) => route.side === "defend");
		const picked = invasionRoutes(7, defend);
		expect(picked).toHaveLength(INVASION_DAILY_MISSIONS);
		for (const route of picked) {
			expect(route.side).toBe("attack");
		}
	});

	test("the next map runs on the Attack side", () => {
		const next = getPlaylistNextMap("invasion", DAY);
		expect(next.objective).toBe("none");
		expect(next.entry.aotSide).toBe("attack");
		expect(next.entry.aotRouteId).not.toBeNull();
	});

	test("its runs have their own competitive board", () => {
		expect(playlistOf("invasion", "rift")).toBe("invasion");
	});
});

describe("Invasion contracts", () => {
	test("count BLU's captures and RED's robots on Attack missions", () => {
		const byId = new Map(INVASION_CONTRACTS.map((row) => [row.id, row]));
		expect(byId.get("invasion-special-delivery")).toMatchObject({
			actorField: "cappers",
			event: INVASION_EVENTS.pointCaptured,
			filters: { team: "3" },
			goal: 10,
			mode: "rift",
			title: "Special delivery",
		});
		expect(byId.get("invasion-hostile-takeover")).toMatchObject({
			actorField: "all",
			event: INVASION_EVENTS.robotDestroyed,
			filters: { side: "attack" },
			goal: 200,
			mode: "rift",
			title: "Hostile takeover",
		});
		// Events the plugin raises or hooks, and a filter it reads.
		expect(SUPPORTED_RENOWN_EVENTS).toContain(INVASION_EVENTS.pointCaptured);
		expect(INVASION_EVENTS.robotDestroyed).toBe(ROBOT_DESTROYED_EVENT);
		expect(ROBOT_CONTRACT_FILTER_FIELDS).toContain("side");
		for (const row of INVASION_CONTRACTS) {
			expect(ALWAYS_TRACKED_CONTRACTS).toContain(row);
		}
	});
});
