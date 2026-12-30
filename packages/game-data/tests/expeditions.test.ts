import { describe, expect, test } from "bun:test";

import {
	AOT_BLOCKED_MAPS,
	AOT_POOL_MAPS,
	DEFAULT_TUNABLES,
	EXPEDITION_AOT_MAPS,
	EXPEDITION_BOOSTS_LINE,
	EXPEDITION_LIMITS,
	expeditionServerViews,
	getPlaylistState,
	isExpeditionAotMap,
	MVM_MISSIONS,
	openServerSlots,
	partyFit,
	playlistById,
	pluginTunables,
	steamConnectUrl,
	type TunableOverrides,
	teamSize,
	tunableKeysSet,
	tunablesProblem,
	withoutRetiredTunables,
} from "../src/index";

// Free-for-all Expeditions (expeditions.ts). Example data only: the servers
// below are made up.

const NOW = new Date("2026-12-01T10:00:00.000Z");
const STOCK_MAPS = new Set(MVM_MISSIONS.map((mission) => mission.mapId));

describe("the Expedition map pool", () => {
	test("an AOT map is in the pool only once it passes its test run", () => {
		expect(isExpeditionAotMap("cp_badlands")).toBe(true);
		expect(isExpeditionAotMap("cp_foundry")).toBe(false);
		expect(isExpeditionAotMap("pl_unknown")).toBe(false);
		const blocked = AOT_BLOCKED_MAPS[0];
		if (blocked) {
			expect(isExpeditionAotMap(blocked.mapId)).toBe(false);
		}
		expect(
			EXPEDITION_AOT_MAPS.filter((entry) => entry.suite === "pass").map(
				(entry) => entry.mapId
			)
		).toEqual(AOT_POOL_MAPS.map((map) => map.mapId));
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

	test("the card lists every boost a merc gets (#187)", () => {
		expect(EXPEDITION_BOOSTS_LINE).toBe(
			"Every merc is boosted: endless ammo and metal, 5 health back every second, 20% faster attacks, 25% faster reloads and 25% more max health"
		);
		expect(expeditions.description).toContain(EXPEDITION_BOOSTS_LINE);
		expect(expeditions.versusStock).toContain(EXPEDITION_BOOSTS_LINE);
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

	test("the admin's Expedition size reaches the plugin", () => {
		expect(DEFAULT_TUNABLES.party.expeditionsMaxPlayers).toBe(32);
		const sent = pluginTunables(DEFAULT_TUNABLES, null, NOW);
		expect(sent.expeditionsMaxPlayers).toBe(32);
	});

	test("a stored config with the retired threat and robot numbers still reads and saves", () => {
		const stored = {
			party: {
				expeditionsMaxPlayers: 20,
				expeditionsRobotBase: 8,
				expeditionsRobotCap: 20,
				expeditionsRobotsPerMerc: 2,
				expeditionsThreatBase: 6,
				expeditionsThreatPerMerc: 2,
			},
		} as unknown as TunableOverrides;
		expect(tunablesProblem(stored)).toBeUndefined();
		expect(tunableKeysSet(stored)).toEqual(["party.expeditionsMaxPlayers"]);
		expect(withoutRetiredTunables(stored)).toEqual({
			party: { expeditionsMaxPlayers: 20 },
		});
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

	test("open servers first, then the busiest, with ping data", () => {
		const views = expeditionServerViews([
			{
				...base,
				connectAddress: "203.0.113.5:27015",
				id: "a",
				location: "nbg1",
				players: 4,
			},
			{
				...base,
				connectAddress: "203.0.113.6:27015",
				id: "b",
				players: 30,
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
				players: 3,
				playlistId: "missions",
			},
		]);
		expect(views.map((view) => view.id)).toEqual(["c", "a", "b"]);
		expect(views[1]?.location).toBe("nbg1");
		expect(views[0]?.pingUrl).toBe("https://c.example/ping");
		expect(views[2]?.full).toBe(true);
	});

	test("a server whose last slots are held for mercs who dropped out is full", () => {
		const server = {
			...base,
			connectAddress: "203.0.113.5:27015",
			id: "a",
			players: 27,
		};
		const [held] = expeditionServerViews([{ ...server, heldSlots: 3 }]);
		expect(held).toMatchObject({ full: true, held: 3, players: 27 });
		const [some] = expeditionServerViews([{ ...server, heldSlots: 2 }]);
		expect(some).toMatchObject({ full: false, held: 2 });
		// An older API does not say how many are held.
		const [unsaid] = expeditionServerViews([server]);
		expect(unsaid).toMatchObject({ full: false, held: 0 });
	});

	test("open slots are never below none", () => {
		expect(openServerSlots({ maxPlayers: 6, players: 2 })).toBe(4);
		expect(openServerSlots({ heldSlots: 3, maxPlayers: 6, players: 2 })).toBe(
			1
		);
		expect(openServerSlots({ heldSlots: 3, maxPlayers: 6, players: 6 })).toBe(
			0
		);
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
