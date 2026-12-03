import { describe, expect, test } from "bun:test";
import { HANDOVER_NOTICE_MS, LEADER_IDLE_MS } from "@renown/game-data";

import { idleLeadSuccessor, withLeader, withWant } from "./party-lead";
import {
	MEMBER_AWAY_MS,
	pruneParty,
	publicHandover,
	publicParty,
	type StoredParty,
	type StoredPartyMember,
} from "./party-rules";

// Example data only: the mercs and missions below are made up.

const NOW = Date.parse("2026-12-01T04:00:00.000Z");
const ago = (ms: number) => new Date(NOW - ms);

function merc(
	steamId: string,
	fields: Partial<StoredPartyMember> = {}
): StoredPartyMember {
	return {
		activeAt: ago(0),
		displayName: `Example ${steamId}`,
		image: null,
		joinedAt: ago(600_000),
		seenAt: ago(0),
		steamId,
		userId: `user-${steamId}`,
		...fields,
	};
}

function party(members: StoredPartyMember[], leaderId = "lead"): StoredParty {
	return {
		_id: "party-1",
		code: "K7MV3QXR",
		createdAt: ago(600_000),
		expiresAt: ago(-3_600_000),
		inviteIds: [],
		invites: [],
		leaderId,
		memberIds: members.map((member) => member.steamId),
		members,
		selection: { entryIds: [], pick: "chosen" },
		updatedAt: ago(0),
	};
}

describe("an idle leader", () => {
	test("hands the lead to the longest-standing member who is here", () => {
		const stored = party([
			merc("lead", { activeAt: ago(LEADER_IDLE_MS) }),
			merc("late", { joinedAt: ago(60_000) }),
			merc("early", { joinedAt: ago(300_000) }),
			merc("tabbed-out", {
				joinedAt: ago(500_000),
				seenAt: ago(MEMBER_AWAY_MS),
			}),
			merc("afk", { activeAt: ago(LEADER_IDLE_MS), joinedAt: ago(550_000) }),
		]);
		expect(idleLeadSuccessor(stored, NOW)?.steamId).toBe("early");
	});

	test("keeps the lead while active, alone, or with nobody here", () => {
		const active = party([
			merc("lead", { activeAt: ago(LEADER_IDLE_MS - 1) }),
			merc("other"),
		]);
		expect(idleLeadSuccessor(active, NOW)).toBeUndefined();
		const alone = party([merc("lead", { activeAt: ago(LEADER_IDLE_MS) })]);
		expect(idleLeadSuccessor(alone, NOW)).toBeUndefined();
		const nobody = party([
			merc("lead", { activeAt: ago(LEADER_IDLE_MS) }),
			merc("other", { activeAt: ago(LEADER_IDLE_MS) }),
		]);
		expect(idleLeadSuccessor(nobody, NOW)).toBeUndefined();
	});

	test("a party stored before activity counts the last-seen time", () => {
		const old = party([
			merc("lead", { activeAt: undefined, seenAt: ago(10_000) }),
			merc("other"),
		]);
		expect(idleLeadSuccessor(old, NOW)).toBeUndefined();
	});
});

describe("a change of leader", () => {
	test("is recorded and shown to the party while it is news", () => {
		const stored = party([merc("lead"), merc("other")]);
		const other = stored.members[1] as StoredPartyMember;
		const handed = withLeader(stored, other, "away", NOW);
		expect(handed.leaderId).toBe("other");
		expect(publicParty(handed, "lead", new Map(), NOW).handover).toEqual({
			at: new Date(NOW).toISOString(),
			from: { displayName: "Example lead", steamId: "lead" },
			reason: "away",
			to: { displayName: "Example other", steamId: "other" },
		});
		expect(publicHandover(handed, NOW + HANDOVER_NOTICE_MS)).toBeNull();
		expect(withLeader(handed, other, "promoted", NOW)).toBe(handed);
	});

	test("a leader who leaves or drops out passes it on as news", () => {
		const stored = party([
			merc("lead", { joinedAt: ago(900_000) }),
			merc("second", { joinedAt: ago(800_000) }),
			merc("third", { joinedAt: ago(700_000) }),
		]);
		const left = pruneParty(stored, NOW, undefined, "lead");
		expect(left?.leaderId).toBe("second");
		expect(left?.handover).toMatchObject({
			fromId: "lead",
			reason: "left",
			toId: "second",
		});
		// Another member leaving is no news about the lead.
		const quiet = pruneParty(stored, NOW, undefined, "third");
		expect(quiet?.leaderId).toBe("lead");
		expect(quiet?.handover ?? null).toBeNull();
	});
});

describe("suggestions", () => {
	const available = ["missions:a", "missions:b", "missions:c", "missions:d"];

	test("add, keep one of each, take back, and drop what left the rotation", () => {
		let stored = party([
			merc("lead"),
			merc("other", { wants: ["missions:gone"] }),
		]);
		for (const entryId of ["missions:a", "missions:b", "missions:a"]) {
			const result = withWant(stored, "other", entryId, true, available);
			if (!result.ok) {
				throw new Error(result.message);
			}
			stored = result.party;
		}
		expect(stored.members[1]?.wants).toEqual(["missions:a", "missions:b"]);
		const back = withWant(stored, "other", "missions:a", false, available);
		expect(back.ok && back.party.members[1]?.wants).toEqual(["missions:b"]);
		expect(
			publicParty(stored, "lead", new Map(), NOW).members.map(
				(member) => member.wants
			)
		).toEqual([[], ["missions:a", "missions:b"]]);
	});

	test("refuses a fourth, a mission not in rotation, and a stranger", () => {
		const full = party([
			merc("lead"),
			merc("other", { wants: ["missions:a", "missions:b", "missions:c"] }),
		]);
		expect(
			withWant(full, "other", "missions:d", true, available)
		).toMatchObject({ ok: false, status: 409 });
		expect(
			withWant(full, "other", "missions:z", true, available)
		).toMatchObject({ ok: false, status: 404 });
		expect(
			withWant(full, "nobody", "missions:a", true, available)
		).toMatchObject({ ok: false, status: 404 });
		// Taking one back always works, even when full.
		expect(withWant(full, "other", "missions:a", false, available).ok).toBe(
			true
		);
	});
});
