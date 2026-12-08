import type { PostMatchRematch, PostMatchRematchMember } from "@renown/game-data";

import type {
	StoredGroup,
	StoredGroupMember,
	StoredGroupOutcome,
} from "./post-match-model";

// "Continue with this lobby" as pure rules: who is in a run's group, who is
// ready, when it closes and what it makes of the ready mercs. Nothing here
// reads the database or the clock. services/post-match-lobby-run.ts runs it.

/** A merc who joins the group as their run ends. */
export type GroupEntrant = Pick<
	StoredGroupMember,
	"displayName" | "image" | "leader" | "steamId"
>;

/** A refusal, or the group after a change. */
export type GroupChange =
	| { group: StoredGroup; ok: true }
	| { message: string; ok: false; status: number };

/** Most mercs one group holds: a full Big Squad. */
export const GROUP_MAX = 10;

function refused(status: number, message: string): GroupChange {
	return { message, ok: false, status };
}

/** The mercs still in the group: everyone who did not leave. */
export function activeMembers(group: StoredGroup): StoredGroupMember[] {
	return group.members.filter((member) => !member.leftAt);
}

/** The ready mercs, the first to ready first. */
export function readyMembers(group: StoredGroup): StoredGroupMember[] {
	return activeMembers(group)
		.filter((member) => member.readyAt)
		.sort(
			(a, b) => (a.readyAt?.getTime() ?? 0) - (b.readyAt?.getTime() ?? 0)
		);
}

/**
 * The group of a run with this merc in it: a new one when they are the first
 * whose run ended, or null when the group is closed or full (the merc then
 * has none).
 */
export function joinGroup(
	group: StoredGroup | null,
	entrant: GroupEntrant,
	fresh: Omit<StoredGroup, "memberIds" | "members">,
	now: number
): StoredGroup | null {
	const base = group ?? { ...fresh, memberIds: [], members: [] };
	if (base.state !== "open" || base.endsAt.getTime() <= now) {
		return null;
	}
	if (base.memberIds.includes(entrant.steamId)) {
		return base;
	}
	if (base.members.length >= GROUP_MAX) {
		return null;
	}
	const member: StoredGroupMember = {
		...entrant,
		joinedAt: new Date(now),
		leftAt: null,
		readyAt: null,
	};
	return {
		...base,
		memberIds: [...base.memberIds, entrant.steamId],
		members: [...base.members, member],
	};
}

function openMember(
	group: StoredGroup | null,
	steamId: string,
	now: number
): { group: StoredGroup; member: StoredGroupMember } | GroupChange {
	if (!(group && group.memberIds.includes(steamId))) {
		return refused(404, "You are not in a lobby after a run");
	}
	if (group.state !== "open" || group.endsAt.getTime() <= now) {
		return refused(409, "The lobby has closed");
	}
	const member = group.members.find((entry) => entry.steamId === steamId);
	if (!member || member.leftAt) {
		return refused(409, "You left this lobby");
	}
	return { group, member };
}

function withMember(
	group: StoredGroup,
	steamId: string,
	change: Partial<StoredGroupMember>
): StoredGroup {
	return {
		...group,
		members: group.members.map((member) =>
			member.steamId === steamId ? { ...member, ...change } : member
		),
	};
}

/** The merc readies up. Readying twice changes nothing. */
export function readyUp(
	group: StoredGroup | null,
	steamId: string,
	now: number
): GroupChange {
	const found = openMember(group, steamId, now);
	if ("ok" in found) {
		return found;
	}
	if (found.member.readyAt) {
		return { group: found.group, ok: true };
	}
	return {
		group: withMember(found.group, steamId, { readyAt: new Date(now) }),
		ok: true,
	};
}

/** The merc leaves the group: they are no longer counted. */
export function leaveGroup(
	group: StoredGroup | null,
	steamId: string,
	now: number
): GroupChange {
	const found = openMember(group, steamId, now);
	if ("ok" in found) {
		return found;
	}
	return {
		group: withMember(found.group, steamId, {
			leftAt: new Date(now),
			readyAt: null,
		}),
		ok: true,
	};
}

/**
 * True when the group closes now: its timer ran out, or every merc still in
 * it is ready (one at least). A group nobody is left in closes too.
 */
export function groupDue(group: StoredGroup, now: number): boolean {
	if (group.state !== "open") {
		return false;
	}
	if (group.endsAt.getTime() <= now) {
		return true;
	}
	const active = activeMembers(group);
	return active.length === 0 || active.every((member) => member.readyAt);
}

/** What the group makes of its ready mercs, and who falls back. */
export interface GroupPlan {
	/** Mercs who left or did not ready: their own auto-queue, if on. */
	fallback: string[];
	outcome: StoredGroupOutcome;
}

/**
 * The plan for a group that closes. The ready mercs (minus those whose
 * ticket already holds a match) form one party, led by the first ready merc
 * who led a party in the run, else the first to ready. The party takes at
 * most `seats` (the playlist's team today: 6, or 10 on a Big Squad day,
 * and the party cap); the ready mercs past that, and a merc who is the only
 * one ready, are queued on their own.
 */
export function planGroup(
	group: StoredGroup,
	inMatch: ReadonlySet<string>,
	seats: number
): GroupPlan {
	const ready = readyMembers(group);
	const held = ready.filter((member) => inMatch.has(member.steamId));
	const free = ready.filter((member) => !inMatch.has(member.steamId));
	const readyIds = new Set(ready.map((member) => member.steamId));
	const fallback = group.members
		.filter((member) => !readyIds.has(member.steamId))
		.map((member) => member.steamId);
	const outcome: StoredGroupOutcome = {
		failures: {},
		inMatch: held.map((member) => member.steamId),
		party: [],
		partyLeader: null,
		solo: [],
	};
	if (free.length === 1) {
		outcome.solo = [free[0]!.steamId];
	} else if (free.length > 1) {
		const leader = free.find((member) => member.leader) ?? free[0]!;
		const ordered = [
			leader,
			...free.filter((member) => member.steamId !== leader.steamId),
		].map((member) => member.steamId);
		const cap = Math.max(1, Math.trunc(seats));
		outcome.party = ordered.slice(0, cap);
		outcome.partyLeader = leader.steamId;
		outcome.solo = ordered.slice(cap);
		// A party of one is a merc on their own.
		if (outcome.party.length === 1) {
			outcome.solo = [...outcome.party, ...outcome.solo];
			outcome.party = [];
			outcome.partyLeader = null;
		}
	}
	return { fallback, outcome };
}

/** The group after it closed with this outcome. */
export function closeGroup(
	group: StoredGroup,
	outcome: StoredGroupOutcome,
	now: number
): StoredGroup {
	const formed = outcome.party.length > 0 || outcome.solo.length > 0;
	return {
		...group,
		closedAt: new Date(now),
		outcome,
		state: formed ? "formed" : "closed",
	};
}

function nameOf(group: StoredGroup, steamId: string | null): string {
	return (
		group.members.find((member) => member.steamId === steamId)?.displayName ??
		"a merc"
	);
}

/** One line on what came of the group, for one merc. */
export function outcomeLine(group: StoredGroup, viewer: string): string | null {
	const { outcome } = group;
	if (group.state === "open" || !outcome) {
		return null;
	}
	const me = group.members.find((member) => member.steamId === viewer);
	if (outcome.party.includes(viewer)) {
		const failure = outcome.partyLeader
			? outcome.failures[outcome.partyLeader]
			: undefined;
		const lead =
			outcome.partyLeader === viewer
				? "you lead"
				: `led by ${nameOf(group, outcome.partyLeader)}`;
		return failure
			? `Your party of ${outcome.party.length} is formed (${lead}), but the queue refused: ${failure}`
			: `Queued together: a party of ${outcome.party.length}, ${lead}.`;
	}
	if (outcome.solo.includes(viewer)) {
		const failure = outcome.failures[viewer];
		if (failure) {
			return `The queue refused: ${failure}`;
		}
		return outcome.party.length > 0
			? "The party was full: you are queued on your own."
			: "Nobody else readied up: you are queued on your own.";
	}
	if (outcome.inMatch.includes(viewer)) {
		return "You already have a match: you keep it.";
	}
	if (me?.leftAt) {
		return "You left this lobby.";
	}
	return outcome.party.length > 0 || outcome.solo.length > 0
		? "The lobby went on without you."
		: "Nobody readied up.";
}

/** The group as one of its mercs sees it. */
export function publicGroup(
	group: StoredGroup,
	viewer: string
): PostMatchRematch {
	const members: PostMatchRematchMember[] = group.members.map((member) => ({
		displayName: member.displayName,
		image: member.image,
		leader: member.leader,
		left: Boolean(member.leftAt),
		ready: Boolean(member.readyAt) && !member.leftAt,
		steamId: member.steamId,
		you: member.steamId === viewer,
	}));
	const active = members.filter((member) => !member.left);
	return {
		endsAt: group.endsAt.toISOString(),
		id: group._id,
		members,
		outcome: outcomeLine(group, viewer),
		playlistId: group.playlistId,
		ready: active.filter((member) => member.ready).length,
		state: group.state,
		total: active.length,
	};
}
