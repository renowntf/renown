import { describe, expect, test } from "bun:test";

import type { PartyStatus, TradeBoard, TradeOffer } from "@renown/game-data";

import {
	endedInvites,
	partyChanges,
	partyNotifications,
	tradeNotifications,
} from "./notification-producers";
import { POP_FRESH_MS } from "./notification-view";

// Example data only: made-up mercs, offers and parties on a fixed day.
const NOW = Date.parse("2026-11-30T12:00:00.000Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();

const PLAYER = {
	avatarUrl: null,
	displayName: "Example Spy",
	id: "spy",
	online: true,
	seasonLevel: 4,
};

function offer(fields: Partial<TradeOffer>): TradeOffer {
	return {
		closedAt: null,
		counterOf: null,
		createdAt: ago(60_000),
		expiresAt: new Date(NOW + 86_400_000).toISOString(),
		hash: "example-hash",
		id: "o1",
		incoming: true,
		message: "",
		number: 1,
		partner: PLAYER,
		status: "open",
		theirItems: [],
		waitsUntil: null,
		yourItems: [],
		...fields,
	};
}

describe("the site's own notices", () => {
	test("trades: open offers to you, live invites, and your answered offers", () => {
		const board: TradeBoard = {
			blockedReason: null,
			blocks: [],
			hidesGoods: false,
			historyCut: false,
			inventory: [],
			invites: [
				{
					expiresAt: new Date(NOW + 60_000).toISOString(),
					id: "live-1",
					partner: PLAYER,
				},
			],
			liveId: null,
			offers: [
				offer({ id: "o1" }),
				offer({ counterOf: "o0", id: "o2" }),
				offer({ id: "o3", status: "declined" }),
				offer({
					closedAt: ago(60_000),
					id: "o4",
					incoming: false,
					status: "accepted",
				}),
				offer({
					closedAt: ago(2 * POP_FRESH_MS),
					id: "o5",
					incoming: false,
					status: "declined",
				}),
			],
			playerId: "me",
		};
		const made = tradeNotifications(board, NOW);
		expect(
			made.map((item) => [item.kind, item.data.offerId ?? item.data.inviteId])
		).toEqual([
			["trade_invite", "live-1"],
			["trade_offer", "o1"],
			["trade_countered", "o2"],
			["trade_accepted", "o4"],
		]);
		expect(made[0]?.actions.map((action) => action.id)).toEqual([
			"accept",
			"decline",
		]);
		expect(made.every((item) => item.id.startsWith("local:"))).toBe(true);
		expect(tradeNotifications(null, NOW)).toEqual([]);

		// The invite is over once the board no longer lists it, or says the
		// merc is at that counter.
		expect(endedInvites(null, board)).toEqual([]);
		expect(endedInvites(board, board)).toEqual([]);
		expect(endedInvites(board, null)).toEqual([]);
		expect(endedInvites(board, { ...board, invites: [] })).toEqual(["live-1"]);
		expect(
			endedInvites(null, { ...board, invites: [], liveId: "live-2" })
		).toEqual(["live-2"]);
	});

	const me = {
		arrivedAt: null,
		away: false,
		cleared: [],
		displayName: "Me",
		image: null,
		leader: true,
		steamId: "1",
		you: true,
	};
	const heavy = {
		...me,
		displayName: "Example Heavy",
		leader: false,
		steamId: "2",
		you: false,
	};
	const medic = { ...heavy, displayName: "Example Medic", steamId: "3" };
	function status(
		members: (typeof me)[],
		extra: Partial<PartyStatus> = {}
	): PartyStatus {
		return {
			generatedAt: ago(0),
			invites: [],
			lobby: { generatedAt: ago(0), playlists: [] },
			me: { cleared: [], displayName: "Me", image: null, steamId: "1" },
			open: true,
			party: {
				code: "ABC",
				id: "p1",
				members,
				pending: [],
				selection: { entryIds: [] } as never,
			},
			queue: null,
			...extra,
		};
	}

	test("party: invites and a ready match", () => {
		const made = partyNotifications(
			status([me], {
				invites: [
					{
						from: { displayName: "Example Pyro", image: null, steamId: "9" },
						members: 3,
						partyId: "p9",
						sentAt: ago(0),
					},
				],
				queue: {
					entryIds: [],
					etaSeconds: null,
					joinedAt: ago(30_000),
					match: {
						connectAddress: "203.0.113.10:27015",
						entryId: null,
						expiresAt: new Date(NOW + 30_000).toISOString(),
						label: "Example Missions",
						serverId: "srv-1",
					},
					position: 0,
					stage: "ready",
				},
			}),
			[],
			NOW
		);
		expect(made.map((item) => item.kind)).toEqual([
			"queue_ready",
			"party_invite",
		]);
		expect(made[0]?.data).toMatchObject({
			connectAddress: "203.0.113.10:27015",
			matchId: "srv-1",
		});
		expect(made[1]?.data.partyId).toBe("p9");
		expect(made[1]?.body).toContain("3 mercs");
	});

	test("party: who joined and who left, never yourself", () => {
		const changes = partyChanges(status([me, heavy]), status([me, medic]), NOW);
		expect(changes.map((item) => [item.kind, item.data.steamId])).toEqual([
			["party_joined", "3"],
			["party_left", "2"],
		]);
		expect(partyChanges(null, status([me, heavy]), NOW)).toEqual([]);
	});

	test("party: a new leader is one card while it is news", () => {
		const handed = status([{ ...me, leader: true }, heavy]);
		const party = handed.party;
		if (!party) {
			throw new Error("example party missing");
		}
		const handover = {
			at: ago(10_000),
			from: { displayName: "Example Heavy", steamId: "2" },
			reason: "away" as const,
			to: { displayName: "Me", steamId: "1" },
		};
		const made = partyNotifications(
			{ ...handed, party: { ...party, handover } },
			[],
			NOW
		);
		expect(made).toHaveLength(1);
		expect(made[0]).toMatchObject({
			body: "Example Heavy was away for 5 minutes. You pick the missions and start the queue now.",
			data: { partyId: "p1", steamId: "1" },
			expiresAt: new Date(NOW - 10_000 + 120_000).toISOString(),
			id: `local:party_leader:p1:${handover.at}`,
			kind: "party_leader",
			title: "You lead the party now",
		});
		// Without a handover, or once the API stops sending it, no card.
		expect(partyNotifications(handed, [], NOW)).toEqual([]);
	});
});
