import type {
	PostMatchRematch,
	PostMatchRematchMember,
} from "@renown/game-data";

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

/**
 * How long a group gathers before everyone being ready can close it. Every
 * merc's end screen opens as the run ends, but each one joins the group only
 * when its ticket reaches the API, one by one. A merc who readies at once
 * must not close a group of one and leave the squad behind (#221). The sweep
 * closes a group whose mercs all readied while it gathered.
 */
export const GROUP_GATHER_MS = 15_000;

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
		.sort((a, b) => (a.readyAt?.getTime() ?? 0) - (b.readyAt?.getTime() ?? 0));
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
 * True when the group closes now: its timer ran out, or, once it gathered
 * (`GROUP_GATHER_MS`), nobody is left to wait for. A merc still on the run's
 * server (`staying`) who did not ready plays on there, so a ready merc who
 * left the server does not wait for them. While every ready merc is still on
 * the server the group waits for the others until its timer: the squad is
 * together there anyway, and each may still ready to be in the party. A
 * group nobody is left in closes too.
 */
export function groupDue(
	group: StoredGroup,
	now: number,
	staying: ReadonlySet<string> = new Set()
): boolean {
	if (group.state !== "open") {
		return false;
	}
	if (group.endsAt.getTime() <= now) {
		return true;
	}
	const active = activeMembers(group);
	if (active.length === 0) {
		return true;
	}
	if (now - group.openedAt.getTime() < GROUP_GATHER_MS) {
		return false;
	}
	if (active.every((member) => member.readyAt)) {
		return true;
	}
	const away = (member: StoredGroupMember) => !staying.has(member.steamId);
	return (
		active.every((member) => member.readyAt || !away(member)) &&
		active.some((member) => member.readyAt && away(member))
	);
}

/** Who is in a merc's party now, and since when. */
export type PartySince = readonly Pick<
	StoredGroupMember,
	"joinedAt" | "steamId"
>[];

/**
 * The ready mercs who stay in the party they are in now (`parties`, by merc):
 * it has someone from outside the group, and it changed after they readied,
 * as when they took a friend's invite (#926). A party of the group's own
 * mercs does not count: it goes on in the group's party.
 */
export function readyElsewhere(
	group: StoredGroup,
	parties: ReadonlyMap<string, PartySince>
): Set<string> {
	const elsewhere = readyMembers(group).filter(({ readyAt, steamId }) => {
		const party = parties.get(steamId) ?? [];
		return (
			party.some((member) => !group.memberIds.includes(member.steamId)) &&
			party.some(
				(member) => member.joinedAt.getTime() > (readyAt?.getTime() ?? 0)
			)
		);
	});
	return new Set(elsewhere.map((member) => member.steamId));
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
 * who led a party in the run, else the first to ready. That holds for those
 * still on the run's server too (`staying`): the server keeps them together
 * for its next run only, the party until they leave it (#221). The party
 * takes at most `seats` (the playlist's team today: 6, or 10 on a Big Squad
 * day, and the party cap); the ready mercs past that, and a merc who is the
 * only one ready, are queued on their own, unless they are on the server:
 * then they play on there, as everyone does who stayed and did not ready.
 * Those in a party of their own (`elsewhere`) do not count as ready.
 */
export function planGroup(
	group: StoredGroup,
	inMatch: ReadonlySet<string>,
	seats: number,
	staying: ReadonlySet<string> = new Set(),
	elsewhere: ReadonlySet<string> = new Set()
): GroupPlan {
	const stayed = activeMembers(group)
		.filter((member) => staying.has(member.steamId))
		.map((member) => member.steamId);
	const ready = readyMembers(group).filter(
		(member) => !elsewhere.has(member.steamId)
	);
	const held = ready.filter((member) => inMatch.has(member.steamId));
	const free = ready.filter((member) => !inMatch.has(member.steamId));
	const settled = new Set([
		...stayed,
		...ready.map((member) => member.steamId),
	]);
	const fallback = group.members
		.filter((member) => !settled.has(member.steamId))
		.map((member) => member.steamId);
	const outcome: StoredGroupOutcome = {
		elsewhere: [...elsewhere],
		failures: {},
		inMatch: held.map((member) => member.steamId),
		party: [],
		partyLeader: null,
		solo: [],
		stayed,
	};
	if (free.length > 0) {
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
		outcome.solo = outcome.solo.filter((steamId) => !staying.has(steamId));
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

/** The mercs of the new party who were still on the run's server. */
export function partyOnServer(outcome: StoredGroupOutcome): string[] {
	return outcome.party.filter((steamId) => outcome.stayed?.includes(steamId));
}

/** What came of the group for a merc of its party. */
function partyLine(outcome: StoredGroupOutcome, viewer: string): string {
	const failure = outcome.partyLeader
		? outcome.failures[outcome.partyLeader]
		: undefined;
	// A refusal is the queue's own line ("Servers are closed right now").
	if (failure) {
		return failure;
	}
	const size = outcome.party.length;
	const here = partyOnServer(outcome);
	if (here.length === 0) {
		return `Lobby queued, ${size} mercs`;
	}
	return here.includes(viewer)
		? `You are one party of ${size} now and play on here`
		: `You are one party of ${size} now. Rejoin the others on the server.`;
}

/** One line on what came of the group, for one merc. */
export function outcomeLine(group: StoredGroup, viewer: string): string | null {
	const { outcome } = group;
	if (group.state === "open" || !outcome) {
		return null;
	}
	const me = group.members.find((member) => member.steamId === viewer);
	if (outcome.party.includes(viewer)) {
		return partyLine(outcome, viewer);
	}
	if (outcome.elsewhere?.includes(viewer)) {
		return "You are in another party now";
	}
	if (outcome.stayed?.includes(viewer)) {
		return "Stayed on the server with the crew";
	}
	if (outcome.solo.includes(viewer)) {
		const failure = outcome.failures[viewer];
		if (failure) {
			return failure;
		}
		return outcome.party.length > 0
			? "The lobby was full, you are queued on your own"
			: "You are queued on your own";
	}
	if (outcome.inMatch.includes(viewer)) {
		return "You already have a match";
	}
	if (me?.leftAt) {
		return "You left the lobby";
	}
	return outcome.party.length > 0 || outcome.solo.length > 0
		? "The lobby went on without you"
		: "Nobody readied up";
}

/**
 * The group as one of its mercs sees it. `stayed` is a merc still on the
 * run's server (`staying`; once closed, as it was then): they play on there
 * with the crew, ready or not. `ready` is by hand only, so that they too are
 * asked: only a ready merc is in the party (#221).
 */
export function publicGroup(
	group: StoredGroup,
	viewer: string,
	staying: ReadonlySet<string> = new Set()
): PostMatchRematch {
	const stayed = new Set(
		group.state === "open" ? staying : (group.outcome?.stayed ?? [])
	);
	const elsewhere = new Set(group.outcome?.elsewhere ?? []);
	const members: PostMatchRematchMember[] = group.members.map((member) => {
		const here = stayed.has(member.steamId) && !member.leftAt;
		return {
			displayName: member.displayName,
			image: member.image,
			leader: member.leader,
			left: Boolean(member.leftAt),
			ready:
				Boolean(member.readyAt) &&
				!member.leftAt &&
				!elsewhere.has(member.steamId),
			stayed: here,
			steamId: member.steamId,
			you: member.steamId === viewer,
		};
	});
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
