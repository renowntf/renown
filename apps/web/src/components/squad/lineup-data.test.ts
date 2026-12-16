import { describe, expect, test } from "bun:test";
import type {
	PartyMember,
	PartyQueue,
	PartyQueueStage,
	PartyStatus,
} from "@renown/game-data";

import { ARRIVED_LABEL, partyLineup } from "./lineup-data";

// The green check of the squad lineup (tone `ready`) is drawn from one real
// fact only: when the member's game client joined the server of the party's
// match (`arrivedAt`, kept by the API for the whole mission), in a party of
// two or more. Who readied up before the queue is a word on the plate, never
// that check. Example data only: made-up mercs and times.

const AT = "2026-12-08T08:00:00.000Z";
const SAYS_READY = /ready/i;
const STAGES: readonly PartyQueueStage[] = [
	"searching",
	"starting",
	"preparing",
	"ready",
];

function member(index: number, fields: Partial<PartyMember> = {}): PartyMember {
	return {
		arrivedAt: null,
		away: false,
		cleared: [],
		displayName: `Example Merc ${index}`,
		image: null,
		leader: index === 1,
		steamId: `76561198${String(index).padStart(9, "0")}`,
		you: index === 1,
		...fields,
	};
}

function queueAt(stage: PartyQueueStage): PartyQueue {
	const matched = stage === "preparing" || stage === "ready";
	return {
		entryIds: [],
		etaSeconds: null,
		joinedAt: AT,
		match: matched
			? {
					connectAddress: stage === "ready" ? "203.0.113.5:27015" : null,
					entryId: null,
					expiresAt: AT,
					label: "Example Missions",
					serverId: "teufort-01",
				}
			: null,
		position: matched ? 0 : 1,
		stage,
	};
}

/** A party answer: `members` null is a player with no party. */
function statusOf(
	members: readonly PartyMember[] | null,
	queue: PartyQueue | null
): PartyStatus {
	return {
		generatedAt: AT,
		invites: [],
		lobby: { generatedAt: AT, playlists: [] },
		me: {
			cleared: [],
			displayName: "Example Merc 1",
			image: null,
			steamId: member(1).steamId,
		},
		open: true,
		party: members
			? {
					code: "ABCDEFGH",
					id: "example-party",
					members,
					pending: [],
					selection: { entryIds: [], pick: "chosen" },
				}
			: null,
		queue,
	};
}

function tones(status: PartyStatus) {
	return partyLineup(status).mercs.map((merc) => merc.status?.tone ?? null);
}

describe("a solo player never gets the green check", () => {
	const solos = {
		"a party of one": [member(1, { arrivedAt: AT })],
		"no party": null,
	} as const;
	for (const [name, members] of Object.entries(solos)) {
		test(`${name}: no status out of the queue`, () => {
			expect(partyLineup(statusOf(members, null)).mercs[0]?.status).toBeNull();
		});
		test(`${name}: no badge while the queue runs, slot held once ready`, () => {
			const seen = STAGES.map((stage) => {
				const [merc] = partyLineup(statusOf(members, queueAt(stage))).mercs;
				expect(merc?.status?.tone).not.toBe("ready");
				return merc?.status;
			});
			// The queue's clock says it already (#106).
			expect(seen).toEqual([
				null,
				null,
				null,
				{ label: "Slot held", tone: "held" },
			]);
		});
	}
});

describe("a party of two", () => {
	test("out of the queue, the members who are here have no status", () => {
		const status = statusOf([member(1), member(2)], null);
		expect(tones(status)).toEqual([null, null]);
		const away = statusOf([member(1), member(2, { away: true })], null);
		expect(partyLineup(away).mercs.map((merc) => merc.status)).toEqual([
			null,
			{ label: "Away", tone: "away" },
		]);
	});

	test("the member who arrived on the match has the check, alone", () => {
		const status = statusOf(
			[member(1), member(2, { arrivedAt: AT })],
			queueAt("ready")
		);
		expect(partyLineup(status).mercs.map((merc) => merc.status)).toEqual([
			{ label: "Slot held", tone: "held" },
			{ label: ARRIVED_LABEL, tone: "ready" },
		]);
		expect(ARRIVED_LABEL).not.toMatch(SAYS_READY);
	});

	test("the check stays for the mission, after the queue let the slot go", () => {
		const status = statusOf(
			[member(1), member(2, { arrivedAt: AT, away: true })],
			null
		);
		expect(partyLineup(status).mercs.map((merc) => merc.status)).toEqual([
			null,
			{ label: ARRIVED_LABEL, tone: "ready" },
		]);
	});

	test("before the queue, the members read ready or not ready", () => {
		const status = statusOf(
			[
				member(1, { queued: false, ready: true }),
				member(2, { queued: false, ready: true }),
				member(3, { queued: false, ready: false }),
			],
			null
		);
		expect(partyLineup(status).mercs.map((merc) => merc.status)).toEqual([
			null,
			{ label: "Ready", tone: "readied" },
			{ label: "Not ready", tone: "waiting" },
		]);
	});

	test("in the queue, a member who left it reads so, on every page", () => {
		const members = [
			member(1, { queued: true, ready: true }),
			member(2, { queued: false, ready: false }),
		];
		const out = { label: "Not in queue", tone: "waiting" } as const;
		expect(
			partyLineup(statusOf(members, queueAt("ready"))).mercs.map(
				(merc) => merc.status
			)
		).toEqual([{ label: "Slot held", tone: "held" }, out]);
		// The page of the member who left: no queue of their own.
		expect(
			partyLineup(statusOf(members, null)).mercs.map((merc) => merc.status)
		).toEqual([null, out]);
	});

	test("a ready member in the queue does not read Ready again", () => {
		const members = [
			member(1, { queued: true, ready: true }),
			member(2, { queued: true, ready: true }),
		];
		for (const stage of ["searching", "starting", "preparing"] as const) {
			expect(tones(statusOf(members, queueAt(stage)))).toEqual([null, null]);
		}
	});

	test("nobody arrived, nobody has the check", () => {
		for (const stage of STAGES) {
			const status = statusOf([member(1), member(2)], queueAt(stage));
			expect(tones(status)).not.toContain("ready");
		}
	});
});
