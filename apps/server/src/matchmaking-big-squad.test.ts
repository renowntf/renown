import { describe, expect, test } from "bun:test";
import {
	BIG_SQUAD_TEAM_SIZE,
	getPlaylistState,
	STOCK_TEAM_SIZE,
	teamSize,
} from "@renown/game-data";

import type { StoredServerHeartbeat } from "./domain";
import { planPlaylist, type StoredQueueTicket } from "./matchmaking";
import { seatCap } from "./matchmaking-plan";
import { fitSelection } from "./party-fit";

// Big Squad: a server gets no more seats than the team of the window it runs,
// whatever maxPlayers it reports.

const NOW = Date.parse("2026-11-28T12:00:00.000Z");

function server(
	fields: Partial<StoredServerHeartbeat> = {}
): StoredServerHeartbeat {
	return {
		connectAddress: "203.0.113.5:27015",
		label: "Example Elite Ops",
		map: "mvm_mannworks",
		maxPlayers: 10,
		missionId: "",
		mode: "rift",
		players: 0,
		playlistId: "elite",
		sequence: 1,
		serverId: "elite-01",
		status: "live",
		syncedAt: new Date(NOW),
		...fields,
	};
}

function ticket(
	order: number,
	fields: Partial<StoredQueueTicket> = {}
): StoredQueueTicket {
	return {
		_id: `7656119800000${String(order).padStart(4, "0")}`,
		displayName: `Example Merc ${order}`,
		expiresAt: new Date(NOW + 300_000),
		joinedAt: new Date(NOW - 60_000 + order * 1000),
		playlistId: "elite",
		seenAt: new Date(NOW),
		userId: `user-${order}`,
		...fields,
	};
}

function party(size: number, partyId = "party-big"): StoredQueueTicket[] {
	return Array.from({ length: size }, (_, index) =>
		ticket(index + 1, { partyId })
	);
}

describe("seatCap", () => {
	test("caps what a server reports at the window's team", () => {
		expect(seatCap(10, STOCK_TEAM_SIZE)).toBe(6);
		expect(seatCap(10, BIG_SQUAD_TEAM_SIZE)).toBe(10);
		expect(seatCap(32, BIG_SQUAD_TEAM_SIZE)).toBe(10);
	});

	test("never raises a server above what it reports", () => {
		expect(seatCap(6, BIG_SQUAD_TEAM_SIZE)).toBe(6);
		expect(seatCap(4, STOCK_TEAM_SIZE)).toBe(4);
	});

	test("without a team size the report stands, as before", () => {
		expect(seatCap(10)).toBe(10);
		expect(seatCap(10, Number.NaN)).toBe(10);
	});
});

describe("planPlaylist with a team size", () => {
	test("a 6-merc window never seats a 7th merc on a server that reports 10", () => {
		const plan = planPlaylist(
			"elite",
			{
				heartbeats: [server({ players: 5 })],
				held: [],
				tickets: [ticket(1), ticket(2), ticket(3)],
			},
			NOW,
			{ teamSize: STOCK_TEAM_SIZE }
		);
		expect(plan.openSlots).toBe(1);
		expect(plan.seats.size).toBe(1);
		expect(plan.seats.has(ticket(1)._id)).toBe(true);
		expect(plan.unseated.map((waiting) => waiting._id)).toEqual([
			ticket(2)._id,
			ticket(3)._id,
		]);
	});

	test("a full 6-merc server is not open at all", () => {
		const plan = planPlaylist(
			"elite",
			{ heartbeats: [server({ players: 6 })], held: [], tickets: [ticket(1)] },
			NOW,
			{ teamSize: STOCK_TEAM_SIZE }
		);
		expect(plan.openSlots).toBe(0);
		expect(plan.seats.size).toBe(0);
	});

	test("a Big Squad window seats up to 10", () => {
		const plan = planPlaylist(
			"elite",
			{
				heartbeats: [server({ players: 5 })],
				held: [],
				tickets: [
					ticket(1),
					ticket(2),
					ticket(3),
					ticket(4),
					ticket(5),
					ticket(6),
				],
			},
			NOW,
			{ teamSize: BIG_SQUAD_TEAM_SIZE }
		);
		expect(plan.openSlots).toBe(5);
		expect(plan.seats.size).toBe(5);
		expect(plan.unseated).toHaveLength(1);
	});

	test("a party of 8 waits in a 6-merc window and is seated with Big Squad", () => {
		const snapshot = {
			heartbeats: [server()],
			held: [],
			tickets: party(8),
		};
		const stock = planPlaylist("elite", snapshot, NOW, {
			teamSize: STOCK_TEAM_SIZE,
		});
		expect(stock.seats.size).toBe(0);
		expect(stock.unseated).toHaveLength(8);
		const big = planPlaylist("elite", snapshot, NOW, {
			teamSize: BIG_SQUAD_TEAM_SIZE,
		});
		expect(big.seats.size).toBe(8);
		expect(
			new Set([...big.seats.values()].map((seat) => seat.serverId))
		).toEqual(new Set(["elite-01"]));
	});

	test("held slots count against the capped seats", () => {
		const hold = ticket(9, {
			match: {
				connectAddress: "203.0.113.5:27015",
				expiresAt: new Date(NOW + 120_000),
				label: "Example Elite Ops",
				playersAtHold: 4,
				serverId: "elite-01",
			},
		});
		const plan = planPlaylist(
			"elite",
			{
				heartbeats: [server({ players: 4 })],
				held: [hold],
				tickets: [ticket(1), ticket(2)],
			},
			NOW,
			{ teamSize: STOCK_TEAM_SIZE }
		);
		// 6 seats: 4 players and 1 held slot leave one.
		expect(plan.openSlots).toBe(1);
		expect(plan.seats.size).toBe(1);
	});
});

describe("the team size of each playlist's window", () => {
	test("Blitz is 6 in every slot; Missions and Expeditions are 10 only with Big Squad", () => {
		for (let hours = 0; hours < 48; hours += 2) {
			const at = new Date(NOW + hours * 3_600_000);
			const blitz = getPlaylistState("blitz", at);
			expect(
				teamSize({
					maxPlayers: blitz.playlist.maxPlayers,
					modifiers: blitz.current.modifiers,
				})
			).toBe(STOCK_TEAM_SIZE);
			for (const id of ["missions", "expeditions"] as const) {
				const state = getPlaylistState(id, at);
				expect(
					teamSize({
						maxPlayers: state.playlist.maxPlayers,
						modifiers: state.current.modifiers,
					})
				).toBe(
					state.current.modifiers.includes("big_squad")
						? BIG_SQUAD_TEAM_SIZE
						: STOCK_TEAM_SIZE
				);
			}
		}
	});

	test("Elite Ops is 10 in a Big Squad week and 6 in the next", () => {
		const week = 7 * 86_400_000;
		const sizes = [0, 1].map((offset) => {
			const state = getPlaylistState("elite", new Date(NOW + offset * week));
			return teamSize({
				maxPlayers: state.playlist.maxPlayers,
				modifiers: state.current.modifiers,
			});
		});
		expect([...sizes].sort()).toEqual(
			[BIG_SQUAD_TEAM_SIZE, STOCK_TEAM_SIZE].sort()
		);
	});
});

describe("fitSelection", () => {
	const at = new Date(NOW);
	const states = (["missions", "blitz", "elite"] as const).map((id) =>
		getPlaylistState(id, at)
	);
	const elite = states.find((state) => state.playlist.id === "elite");
	const eliteBig = elite?.current.modifiers.includes("big_squad") ?? false;

	test("a party of 6 keeps every playlist it picked", () => {
		const fitted = fitSelection(
			{ entryIds: [], playlistIds: ["missions", "blitz", "elite"] },
			states,
			6
		);
		expect(fitted).toEqual({
			entryIds: [],
			ok: true,
			playlistIds: ["missions", "blitz", "elite"],
		});
	});

	test("a party of 8 drops Blitz, and Elite Ops on a day without Big Squad", () => {
		const fitted = fitSelection(
			{
				entryIds: ["missions:a.pop", "blitz:b.pop", "elite:c.pop"],
				playlistIds: ["missions", "blitz", "elite"],
			},
			states,
			8
		);
		expect(fitted.ok).toBe(true);
		if (fitted.ok) {
			expect(fitted.playlistIds).toEqual(
				eliteBig ? ["missions", "elite"] : ["missions"]
			);
			expect(fitted.entryIds).toEqual(
				eliteBig ? ["missions:a.pop", "elite:c.pop"] : ["missions:a.pop"]
			);
		}
	});

	test("a party of 7 that picked only Blitz is refused with a clear line", () => {
		const fitted = fitSelection(
			{ entryIds: ["blitz:b.pop"], playlistIds: ["blitz"] },
			states,
			7
		);
		expect(fitted).toEqual({
			ok: false,
			reason: "Blitz: up to 6 mercs; your party has 7.",
		});
	});

	test("Expeditions take a party of up to 32, with or without Big Squad", () => {
		const open = [getPlaylistState("expeditions", at), ...states];
		const wanted = {
			entryIds: [],
			playlistIds: ["expeditions", "blitz"] as const,
		};
		for (const size of [7, 12, 32]) {
			expect(fitSelection(wanted, open, size)).toEqual({
				entryIds: [],
				ok: true,
				playlistIds: ["expeditions"],
			});
		}
		expect(
			fitSelection({ entryIds: [], playlistIds: ["expeditions"] }, open, 33)
		).toEqual({
			ok: false,
			reason: "Expeditions: up to 32 mercs; your party has 33.",
		});
	});

	test("an 11th merc fits no other playlist", () => {
		const fitted = fitSelection(
			{ entryIds: [], playlistIds: ["missions"] },
			states,
			11
		);
		expect(fitted).toEqual({
			ok: false,
			reason: "Missions: up to 10 mercs; your party has 11.",
		});
	});
});
