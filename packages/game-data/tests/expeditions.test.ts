import { describe, expect, test } from "bun:test";

import {
	DEFAULT_TUNABLES,
	EXPEDITION_AOT_MAPS,
	EXPEDITION_LIMITS,
	expeditionServerViews,
	expeditionThreatCeiling,
	getPlaylistState,
	isExpeditionAotMap,
	MVM_MISSIONS,
	partyFit,
	playlistById,
	pluginTunables,
	steamConnectUrl,
	teamSize,
	threatLabel,
} from "../src/index";

// Free-for-all Expeditions (expeditions.ts). Example data only: the servers
// below are made up.

const NOW = new Date("2026-12-01T10:00:00.000Z");
const STOCK_MAPS = new Set(MVM_MISSIONS.map((mission) => mission.mapId));

describe("the Expedition map pool", () => {
	test("an AOT map is in the pool only once it passes the suite", () => {
		expect(isExpeditionAotMap("cp_badlands")).toBe(true);
		expect(isExpeditionAotMap("cp_foundry")).toBe(false);
		expect(isExpeditionAotMap("pl_unknown")).toBe(false);
		expect(
			EXPEDITION_AOT_MAPS.filter((entry) => entry.suite === "pass").map(
				(entry) => entry.mapId
			)
		).toEqual(["cp_badlands"]);
	});

	test("every day's Expedition maps are stock MvM maps or passing AOT maps", () => {
		for (let day = 0; day < 30; day++) {
			const state = getPlaylistState(
				"expeditions",
				new Date(NOW.getTime() + day * 86_400_000)
			);
			expect(state.current.entries.length).toBeGreaterThan(0);
			for (const entry of state.current.entries) {
				expect(
					STOCK_MAPS.has(entry.mapId) || isExpeditionAotMap(entry.mapId)
				).toBe(true);
			}
		}
	});
});

describe("a public drop-in server", () => {
	const expeditions = playlistById("expeditions");

	test("Expeditions take up to 32 mercs and are drop-in (#62)", () => {
		expect(expeditions.maxPlayers).toBe(EXPEDITION_LIMITS.maxMercs);
		expect(expeditions.maxPlayers).toBe(32);
		expect(expeditions.dropIn).toBe(true);
	});

	test("a drop-in team is the server's 32, Big Squad or not; a match's is 6, or 10", () => {
		expect(teamSize({ dropIn: true, maxPlayers: 32, modifiers: [] })).toBe(32);
		expect(
			teamSize({ dropIn: true, maxPlayers: 32, modifiers: ["big_squad"] })
		).toBe(32);
		expect(teamSize({ maxPlayers: 30, modifiers: [] })).toBe(6);
		expect(teamSize({ maxPlayers: 30, modifiers: ["big_squad"] })).toBe(10);
	});

	test("a party of 32 fits an Expedition; 33 does not", () => {
		const rules = {
			dropIn: true,
			label: "Expeditions",
			maxPlayers: 32,
			minPlayers: 1,
			modifiers: [] as string[],
		};
		const fit = partyFit(rules, 32);
		expect(fit.ok).toBe(true);
		expect(fit.teamSize).toBe(32);
		const over = partyFit(rules, 33);
		expect(over.problem).toBe("too_big");
		expect(over.reason).toBe("Up to 32 mercs; your party has 33");
	});

	test("the admin's Expedition sizes reach the plugin", () => {
		expect(DEFAULT_TUNABLES.party.expeditionsMaxPlayers).toBe(32);
		expect(DEFAULT_TUNABLES.party.expeditionsRobotCap).toBe(24);
		expect(DEFAULT_TUNABLES.party.expeditionsRobotBase).toBe(5);
		expect(DEFAULT_TUNABLES.party.expeditionsRobotsPerMerc).toBe(3);
		expect(DEFAULT_TUNABLES.party.expeditionsThreatBase).toBe(6);
		expect(DEFAULT_TUNABLES.party.expeditionsThreatPerMerc).toBe(2);
		const sent = pluginTunables(DEFAULT_TUNABLES, null, NOW);
		expect(sent.expeditionsRobotCap).toBe(24);
		expect(sent.expeditionsRobotsPerMerc).toBe(3);
		expect(sent.expeditionsMaxPlayers).toBe(32);
	});
});

describe("threat", () => {
	test("the ceiling is 6 + 2 per merc present", () => {
		expect(expeditionThreatCeiling(0)).toBe(6);
		expect(expeditionThreatCeiling(1)).toBe(8);
		expect(expeditionThreatCeiling(30)).toBe(66);
		expect(expeditionThreatCeiling(4, 10, 1)).toBe(14);
	});

	test("players read Threat N", () => {
		expect(threatLabel(7)).toBe("Threat 7");
		expect(threatLabel(0)).toBe("Threat 1");
	});
});

describe("the Expeditions card's server list", () => {
	const base = {
		label: "Expeditions | Nuremberg",
		mapId: "mvm_bigrock",
		maxPlayers: 30,
		mode: "expedition",
		playlistId: "expeditions",
	};

	test("open servers first, then the busiest, with threat and ping data", () => {
		const views = expeditionServerViews([
			{
				...base,
				connectAddress: "203.0.113.5:27015",
				id: "a",
				location: "nbg1",
				players: 4,
				threat: 9,
			},
			{
				...base,
				connectAddress: "203.0.113.6:27015",
				id: "b",
				players: 30,
				threat: 20,
			},
			{
				...base,
				connectAddress: "203.0.113.7:27015",
				id: "c",
				pingUrl: "https://c.example/ping",
				players: 12,
			},
			{
				...base,
				connectAddress: "203.0.113.8:27015",
				id: "m",
				mode: "rift",
				playlistId: "missions",
				players: 3,
			},
		]);
		expect(views.map((view) => view.id)).toEqual(["c", "a", "b"]);
		expect(views[1]?.threat).toBe(9);
		expect(views[1]?.location).toBe("nbg1");
		expect(views[0]?.threat).toBeNull();
		expect(views[0]?.pingUrl).toBe("https://c.example/ping");
		expect(views[2]?.full).toBe(true);
	});

	test("a Join now link is a plain steam://connect to host:port", () => {
		expect(steamConnectUrl("203.0.113.5:27015")).toBe(
			"steam://connect/203.0.113.5:27015"
		);
		expect(steamConnectUrl("evil.example:27015/+exec")).toBeNull();
		expect(steamConnectUrl(null)).toBeNull();
		const [view] = expeditionServerViews([
			{ ...base, connectAddress: "bad address", id: "x", players: 1 },
		]);
		expect(view?.connectAddress).toBeNull();
	});
});
