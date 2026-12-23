import { describe, expect, test } from "bun:test";

import {
	closeGroup,
	GROUP_GATHER_MS,
	groupDue,
	joinGroup,
	leaveGroup,
	outcomeLine,
	partyOnServer,
	planGroup,
	publicGroup,
	readyUp,
} from "./post-match-lobby";
import { postMatchTuning, type StoredGroup } from "./post-match-model";
import {
	countdownDue,
	fallsBack,
	postMatchState,
	publicRequeue,
	queueAgainOf,
	settleCountdown,
	startCountdown,
	stopCountdown,
} from "./post-match-rules";

// The state machines of post-match: the auto-queue countdown and the lobby
// group of a run. Example data only: the mercs and times are made up.

const T0 = Date.parse("2026-12-08T12:00:00Z");
const ids: [string, string, string] = [
	"76561198000000001",
	"76561198000000002",
	"76561198000000003",
];

function fresh(now = T0): Omit<StoredGroup, "memberIds" | "members"> {
	return {
		_id: "teufort-01:run-1",
		closedAt: null,
		endsAt: new Date(now + postMatchTuning.readyMs),
		expiresAt: new Date(now + postMatchTuning.windowMs),
		openedAt: new Date(now),
		outcome: null,
		playlistId: "missions",
		runId: "run-1",
		serverId: "teufort-01",
		state: "open",
	};
}

function entrant(index: number, leader = false) {
	return {
		displayName: `Example Merc ${index + 1}`,
		image: null,
		leader,
		steamId: ids[index]!,
	};
}

/** A group of the three mercs, the second one the old party leader. */
function groupOfThree(): StoredGroup {
	let group: StoredGroup | null = null;
	for (const [index, leader] of [false, true, false].entries()) {
		group = joinGroup(group, entrant(index, leader), fresh(), T0 + index);
	}
	if (!group) {
		throw new Error("no group");
	}
	return group;
}

function ok(change: ReturnType<typeof readyUp>): StoredGroup {
	if (!change.ok) {
		throw new Error(change.message);
	}
	return change.group;
}

describe("Auto-queue countdown", () => {
	test("runs 10 seconds, then is due", () => {
		const requeue = startCountdown(T0, "missions", null, "run_end");
		expect(requeue.state).toBe("pending");
		expect(requeue.dueAt.getTime()).toBe(T0 + 10_000);
		expect(countdownDue(requeue, T0 + 9999)).toBe(false);
		expect(countdownDue(requeue, T0 + 10_000)).toBe(true);
		expect(countdownDue(null, T0)).toBe(false);
	});

	test("a cancel stops it once, and a settled one stays settled", () => {
		const requeue = startCountdown(T0, "missions", null, "run_end");
		const cancelled = stopCountdown(requeue, T0 + 3000, "You cancelled");
		expect(cancelled.state).toBe("cancelled");
		expect(cancelled.heldByReady).toBe(false);
		expect(countdownDue(cancelled, T0 + 20_000)).toBe(false);
		const queued = settleCountdown(requeue, T0 + 10_000, null);
		expect(queued.state).toBe("queued");
		expect(stopCountdown(queued, T0 + 11_000, "late")).toBe(queued);
		expect(settleCountdown(requeue, T0 + 10_000, "On cooldown").state).toBe(
			"failed"
		);
	});

	test("falls back after leaving the lobby only when it should", () => {
		const pending = startCountdown(T0, "missions", null, "run_end");
		const held = stopCountdown(pending, T0, "readied", true);
		const cancelled = stopCountdown(pending, T0, "cancelled");
		// Setting off, or a ticket already: never.
		expect(fallsBack(held, false, false)).toBe(false);
		expect(fallsBack(held, true, true)).toBe(false);
		// Held by a ready-up: starts again.
		expect(fallsBack(held, true, false)).toBe(true);
		// Cancelled by the merc: stays cancelled.
		expect(fallsBack(cancelled, true, false)).toBe(false);
		// Still counting: nothing new.
		expect(fallsBack(pending, true, false)).toBe(false);
		// None yet, or queued before and the ticket went: starts.
		expect(fallsBack(null, true, false)).toBe(true);
		expect(fallsBack(settleCountdown(pending, T0, null), true, false)).toBe(
			true
		);
	});
});

describe("Who reads which countdown", () => {
	const record = (steamId: string, runId: string, partyId: string | null) => ({
		_id: steamId,
		endedAt: new Date(T0),
		expiresAt: new Date(T0 + postMatchTuning.windowMs),
		groupId: null,
		playlistId: "missions" as const,
		requeue: startCountdown(T0, "missions", partyId, "run_end"),
		runId,
		serverId: "teufort-01",
		updatedAt: new Date(T0),
	});
	const party = {
		leaderId: ids[1]!,
		leaderName: "Example Merc 2",
		partyId: "party-1",
		size: 3,
	};

	test("a merc alone reads their own and may cancel it", () => {
		const own = record(ids[0]!, "run-1", null);
		const shown = publicRequeue(ids[0]!, own, null, null);
		expect(shown?.state).toBe("pending");
		expect(shown?.canCancel).toBe(true);
		expect(shown?.party).toBeNull();
	});

	test("a member reads the leader's party countdown and cannot cancel it", () => {
		const own = { ...record(ids[0]!, "run-1", null), requeue: null };
		const leader = record(ids[1]!, "run-1", "party-1");
		const shown = publicRequeue(ids[0]!, own, party, leader);
		expect(shown?.canCancel).toBe(false);
		expect(shown?.party).toEqual({
			leaderName: "Example Merc 2",
			size: 3,
			youLead: false,
		});
		// The leader may.
		expect(publicRequeue(ids[1]!, leader, party, null)?.canCancel).toBe(true);
	});

	test("a member does not read a leader's countdown about another run", () => {
		const own = { ...record(ids[0]!, "run-1", null), requeue: null };
		const leader = record(ids[1]!, "run-9", null);
		expect(publicRequeue(ids[0]!, own, party, leader)).toBeNull();
	});

	test("Queue again: the leader or a merc alone, not while queued or counting", () => {
		const own = { ...record(ids[0]!, "run-1", null), requeue: null };
		expect(queueAgainOf(own, null, ids[0]!, false, null)).toEqual({
			available: true,
			playlistId: "missions",
			reason: null,
		});
		expect(queueAgainOf(own, null, ids[0]!, true, null).available).toBe(false);
		expect(queueAgainOf(own, party, ids[0]!, false, null).reason).toBe(
			"Example Merc 2 leads the party and queues it"
		);
		expect(queueAgainOf(null, null, ids[0]!, false, null).available).toBe(
			false
		);
		expect(queueAgainOf(own, null, ids[0]!, false, null, false)).toEqual({
			available: false,
			playlistId: "missions",
			reason: "Servers are closed right now",
		});
	});

	test("the state a merc reads ties it together", () => {
		const own = record(ids[0]!, "run-1", null);
		const state = postMatchState({
			autoQueue: true,
			group: groupOfThree(),
			hasTicket: false,
			leaderRecord: null,
			now: T0 + 2000,
			own,
			party: null,
			serversOpen: true,
			staying: new Set(),
			viewer: ids[0]!,
		});
		expect(state.autoQueue).toBe(true);
		expect(state.requeue?.state).toBe("pending");
		expect(state.queueAgain.reason).toBe("The countdown queues you");
		expect(state.rematch?.total).toBe(3);
		expect(state.run).toEqual({
			endedAt: new Date(T0).toISOString(),
			playlistId: "missions",
			runId: "run-1",
		});
	});

	test("no Queue again while ready in the open lobby: the lobby queues", () => {
		const own = { ...record(ids[1]!, "run-1", null), requeue: null };
		const parts = {
			autoQueue: false,
			hasTicket: false,
			leaderRecord: null,
			now: T0 + 2000,
			own,
			party: null,
			serversOpen: true,
			staying: new Set<string>(),
			viewer: ids[1]!,
		};
		const open = ok(readyUp(groupOfThree(), ids[1]!, T0 + 1000));
		expect(postMatchState({ ...parts, group: open }).queueAgain).toEqual({
			available: false,
			playlistId: "missions",
			reason: "You readied up with the lobby",
		});
		// Not ready, or the lobby closed: Queue again is back.
		expect(
			postMatchState({ ...parts, group: groupOfThree() }).queueAgain.available
		).toBe(true);
		expect(
			postMatchState({ ...parts, group: { ...open, state: "closed" } })
				.queueAgain.available
		).toBe(true);
	});
});

describe("Continue with this lobby", () => {
	test("mercs join as their runs end; a closed or full group takes nobody", () => {
		const group = groupOfThree();
		expect(group.memberIds).toEqual(ids);
		// The same merc twice is one.
		expect(joinGroup(group, entrant(0), fresh(), T0 + 5)?.members).toHaveLength(
			3
		);
		// After the timer, nobody joins.
		expect(
			joinGroup(group, entrant(0), fresh(), T0 + postMatchTuning.readyMs)
		).toBeNull();
		// One merc alone shows no lobby.
		const alone = joinGroup(null, entrant(0), fresh(), T0);
		expect(
			postMatchState({
				autoQueue: false,
				group: alone,
				hasTicket: false,
				leaderRecord: null,
				now: T0,
				own: null,
				party: null,
				serversOpen: true,
				staying: new Set(),
				viewer: ids[0]!,
			}).rematch
		).toBeNull();
	});

	test("ready x/y counts mercs who did not leave", () => {
		let group = ok(readyUp(groupOfThree(), ids[0]!, T0 + 1000));
		expect(publicGroup(group, ids[0]!)).toMatchObject({ ready: 1, total: 3 });
		group = ok(leaveGroup(group, ids[2]!, T0 + 2000));
		const shown = publicGroup(group, ids[0]!);
		expect(shown).toMatchObject({ ready: 1, total: 2 });
		expect(shown.members.find((member) => member.you)?.ready).toBe(true);
		expect(shown.members[2]?.left).toBe(true);
		// A merc who left cannot ready again, and an outsider is refused.
		expect(readyUp(group, ids[2]!, T0 + 3000)).toMatchObject({
			ok: false,
			status: 409,
		});
		expect(readyUp(group, "76561198000000099", T0)).toMatchObject({
			ok: false,
			status: 404,
		});
	});

	test("closes when everyone left in it is ready, or when the timer ends", () => {
		let group = groupOfThree();
		expect(groupDue(group, T0 + 1000)).toBe(false);
		expect(groupDue(group, T0 + postMatchTuning.readyMs)).toBe(true);
		group = ok(readyUp(group, ids[0]!, T0 + 1000));
		group = ok(readyUp(group, ids[1]!, T0 + 1100));
		expect(groupDue(group, T0 + 1200)).toBe(false);
		group = ok(leaveGroup(group, ids[2]!, T0 + 1300));
		// Not before it gathered: more of the run's mercs may still come.
		expect(groupDue(group, T0 + 1300)).toBe(false);
		expect(groupDue(group, T0 + GROUP_GATHER_MS)).toBe(true);
		// Readying after it closed is refused.
		expect(readyUp(group, ids[0]!, T0 + postMatchTuning.readyMs).ok).toBe(
			false
		);
	});

	test("the first merc to ready waits for the rest of the run (#221)", () => {
		let group = joinGroup(null, entrant(0), fresh(), T0);
		group = group && ok(readyUp(group, ids[0]!, T0 + 500));
		expect(group && groupDue(group, T0 + 500)).toBe(false);
		group = joinGroup(group, entrant(1), fresh(), T0 + 3000);
		group = joinGroup(group, entrant(2, true), fresh(), T0 + 3200);
		expect(group && groupDue(group, T0 + GROUP_GATHER_MS)).toBe(false);
		group = group && ok(readyUp(group, ids[1]!, T0 + 4000));
		group = group && ok(readyUp(group, ids[2]!, T0 + 5000));
		expect(group && groupDue(group, T0 + 5000)).toBe(false);
		expect(group && groupDue(group, T0 + GROUP_GATHER_MS)).toBe(true);
		expect(group && planGroup(group, new Set(), 6).outcome.party).toHaveLength(
			3
		);
	});

	test("all ready: one party, led by the old party leader", () => {
		let group = groupOfThree();
		group = ok(readyUp(group, ids[2]!, T0 + 1000));
		group = ok(readyUp(group, ids[0]!, T0 + 1100));
		group = ok(readyUp(group, ids[1]!, T0 + 1200));
		const plan = planGroup(group, new Set(), 6);
		expect(plan.outcome.party).toEqual([ids[1], ids[2], ids[0]]);
		expect(plan.outcome.partyLeader).toBe(ids[1]!);
		expect(plan.outcome.solo).toEqual([]);
		expect(plan.fallback).toEqual([]);
	});

	test("without the old leader, the first to ready leads; the rest fall back", () => {
		let group = groupOfThree();
		group = ok(readyUp(group, ids[2]!, T0 + 1000));
		group = ok(readyUp(group, ids[0]!, T0 + 1100));
		const plan = planGroup(group, new Set(), 6);
		expect(plan.outcome.partyLeader).toBe(ids[2]!);
		expect(plan.outcome.party).toEqual([ids[2], ids[0]]);
		expect(plan.fallback).toEqual([ids[1]]);
	});

	test("one ready merc goes alone; nobody ready closes the group", () => {
		let group = ok(readyUp(groupOfThree(), ids[0]!, T0 + 1000));
		group = ok(leaveGroup(group, ids[1]!, T0 + 1100));
		let plan = planGroup(group, new Set(), 6);
		expect(plan.outcome.solo).toEqual([ids[0]]);
		expect(plan.outcome.party).toEqual([]);
		expect(plan.fallback).toEqual([ids[1], ids[2]]);
		const closed = closeGroup(group, plan.outcome, T0 + 60_000);
		expect(closed.state).toBe("formed");
		expect(outcomeLine(closed, ids[0]!)).toBe("You are queued on your own");
		expect(outcomeLine(closed, ids[1]!)).toBe("You left the lobby");
		expect(outcomeLine(closed, ids[2]!)).toBe("The lobby went on without you");
		plan = planGroup(groupOfThree(), new Set(), 6);
		const nobody = closeGroup(groupOfThree(), plan.outcome, T0 + 60_000);
		expect(nobody.state).toBe("closed");
		expect(outcomeLine(nobody, ids[0]!)).toBe("Nobody readied up");
	});

	test("past the team size, the largest party forms and the rest go alone", () => {
		let group = groupOfThree();
		group = ok(readyUp(group, ids[0]!, T0 + 1000));
		group = ok(readyUp(group, ids[1]!, T0 + 1100));
		group = ok(readyUp(group, ids[2]!, T0 + 1200));
		const plan = planGroup(group, new Set(), 2);
		expect(plan.outcome.party).toEqual([ids[1], ids[0]]);
		expect(plan.outcome.solo).toEqual([ids[2]]);
		const closed = closeGroup(group, plan.outcome, T0 + 2000);
		expect(outcomeLine(closed, ids[2]!)).toBe(
			"The lobby was full, you are queued on your own"
		);
		expect(outcomeLine(closed, ids[1]!)).toBe("Lobby queued, 2 mercs");
		expect(outcomeLine(closed, ids[0]!)).toBe("Lobby queued, 2 mercs");
	});

	test("a ready merc whose match is found keeps it and stays out", () => {
		let group = groupOfThree();
		group = ok(readyUp(group, ids[0]!, T0 + 1000));
		group = ok(readyUp(group, ids[1]!, T0 + 1100));
		const plan = planGroup(group, new Set([ids[1]!]), 6);
		expect(plan.outcome.inMatch).toEqual([ids[1]]);
		expect(plan.outcome.solo).toEqual([ids[0]]);
		const closed = closeGroup(group, plan.outcome, T0 + 2000);
		expect(outcomeLine(closed, ids[1]!)).toBe("You already have a match");
	});

	test("a refusal of the queue shows in the outcome", () => {
		let group = groupOfThree();
		group = ok(readyUp(group, ids[0]!, T0 + 1000));
		group = ok(readyUp(group, ids[1]!, T0 + 1100));
		const { outcome } = planGroup(group, new Set(), 6);
		outcome.failures[ids[1]!] = "Example Merc 1 is in a queue cooldown";
		const closed = closeGroup(group, outcome, T0 + 2000);
		expect(outcomeLine(closed, ids[0]!)).toBe(
			"Example Merc 1 is in a queue cooldown"
		);
	});
});

describe("Continue with this lobby, still on the run's server", () => {
	const closes = T0 + GROUP_GATHER_MS;

	/** The group of three with these mercs ready, one after another. */
	function readied(...indexes: number[]): StoredGroup {
		let group = groupOfThree();
		for (const [order, index] of indexes.entries()) {
			group = ok(readyUp(group, ids[index]!, T0 + 1000 + order));
		}
		return group;
	}

	test("a merc who stays is asked too: ready is by hand only (#221)", () => {
		const shown = publicGroup(readied(0), ids[1]!, new Set(ids));
		expect(shown).toMatchObject({ ready: 1, total: 3 });
		expect(shown.members.map((member) => member.ready)).toEqual([
			true,
			false,
			false,
		]);
		expect(shown.members.every((member) => member.stayed)).toBe(true);
	});

	test("the whole squad ready on the server is one party (#221)", () => {
		const staying = new Set(ids);
		// While all are there, the group waits for each of them to answer.
		expect(groupDue(readied(0, 2), closes, staying)).toBe(false);
		const group = readied(0, 2, 1);
		expect(groupDue(group, closes - 1, staying)).toBe(false);
		expect(groupDue(group, closes, staying)).toBe(true);
		const { fallback, outcome } = planGroup(group, new Set(), 6, staying);
		expect(outcome.party).toEqual([ids[1], ids[0], ids[2]]);
		expect(outcome.solo).toEqual([]);
		expect(fallback).toEqual([]);
		expect(partyOnServer(outcome)).toHaveLength(3);
		const closed = closeGroup(group, outcome, closes);
		expect(closed.state).toBe("formed");
		expect(outcomeLine(closed, ids[0]!)).toBe(
			"You are one party of 3 now and play on here"
		);
	});

	test("a merc who left joins the party of those on the server", () => {
		const staying = new Set([ids[0], ids[1]]);
		const group = readied(0, 1, 2);
		const { outcome } = planGroup(group, new Set(), 6, staying);
		const closed = closeGroup(group, outcome, closes);
		expect(outcomeLine(closed, ids[0]!)).toBe(
			"You are one party of 3 now and play on here"
		);
		expect(outcomeLine(closed, ids[2]!)).toBe(
			"You are one party of 3 now. Rejoin the others on the server."
		);
	});

	test("a ready merc who left does not wait for those who stay", () => {
		const group = readied(1, 2);
		const staying = new Set([ids[0]]);
		expect(groupDue(group, closes, staying)).toBe(true);
		const { fallback, outcome } = planGroup(group, new Set(), 6, staying);
		expect(outcome.party).toEqual([ids[1], ids[2]]);
		expect(partyOnServer(outcome)).toEqual([]);
		// The merc on the server plays on there: no auto-queue for them.
		expect(fallback).toEqual([]);
		const closed = closeGroup(group, outcome, closes);
		expect(outcomeLine(closed, ids[1]!)).toBe("Lobby queued, 2 mercs");
		expect(outcomeLine(closed, ids[0]!)).toBe(
			"Stayed on the server with the crew"
		);
	});

	test("nobody on the server is ever queued on their own", () => {
		const staying = new Set(ids);
		const alone = readied(0);
		const one = planGroup(alone, new Set(), 6, staying).outcome;
		expect(one.party).toEqual([]);
		expect(one.solo).toEqual([]);
		const closed = closeGroup(alone, one, closes);
		expect(closed.state).toBe("closed");
		expect(outcomeLine(closed, ids[0]!)).toBe(
			"Stayed on the server with the crew"
		);
		// Past the team size they play on there too.
		const full = planGroup(readied(0, 1, 2), new Set(), 2, staying).outcome;
		expect(full.party).toEqual([ids[1], ids[0]]);
		expect(full.solo).toEqual([]);
	});
});
