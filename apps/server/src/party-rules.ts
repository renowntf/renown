import type {
	MatchmakingSettings,
	Party,
	PartyHandover,
	PartyHandoverReason,
	PartyInvite,
	PlaylistEntry,
	QueueSelection,
	RegionPingMap,
} from "@renown/game-data";
import {
	DEFAULT_MATCHMAKING_SETTINGS,
	entryPlaylistId,
	HANDOVER_NOTICE_MS,
	missionKey,
} from "@renown/game-data";

import type { StoredPartyArrivals } from "./party-arrivals";
import type { StoredPartyReady } from "./party-ready";

// The rules of a party as pure functions: who is in it, who leads it, which
// invites still stand, and what its members see. Nothing here reads the
// database or the clock.

/**
 * A member whose browser did not ask for this long shows as away. A hidden
 * tab asks every 30 seconds, but a browser may slow its timers to one a
 * minute, and the last ask is written down only every SEEN_WRITE_MS: together
 * 75 seconds, so a member behind another tab is not away (#791).
 */
export const MEMBER_AWAY_MS = 90_000;
/** A member whose browser did not ask for this long is out of the party. */
export const MEMBER_GONE_MS = 300_000;
/** An invite nobody answered stands for this long. */
export const INVITE_TTL_MS = 600_000;
/** The MongoDB collection of the party documents. */
export const PARTIES = "renown_parties";
/** A party nobody looked at is removed after this long. */
export const PARTY_TTL_MS = 12 * 3_600_000;
/** A member's last-seen time is written at most this often. */
export const SEEN_WRITE_MS = 15_000;

export type StoredPartyMember = {
	/**
	 * When the member last did something on the site (party-lead.ts). Missing
	 * on a party stored before it: the last-seen time stands in.
	 */
	activeAt?: Date;
	displayName: string;
	image: string | null;
	joinedAt: Date;
	/** The member's latest ping to each region, shown to the party only. */
	pings?: RegionPingMap | null;
	pingsAt?: Date | null;
	seenAt: Date;
	steamId: string;
	userId: string;
	/** Entries the member suggests to the leader, at most PARTY_MAX_WANTS. */
	wants?: string[];
};

/** The last change of leader. */
export type StoredHandover = {
	at: Date;
	fromId: string;
	fromName: string;
	reason: PartyHandoverReason;
	toId: string;
	toName: string;
};

type Named = Pick<StoredPartyMember, "displayName" | "steamId">;

export function handoverRecord(
	from: Named,
	to: Named,
	reason: PartyHandoverReason,
	now: number
): StoredHandover {
	return {
		at: new Date(now),
		fromId: from.steamId,
		fromName: from.displayName,
		reason,
		toId: to.steamId,
		toName: to.displayName,
	};
}

/** The last change of leader while it is news, else null. */
export function publicHandover(
	party: Pick<StoredParty, "handover">,
	now: number
): PartyHandover | null {
	const { handover } = party;
	if (!handover || now - handover.at.getTime() >= HANDOVER_NOTICE_MS) {
		return null;
	}
	return {
		at: handover.at.toISOString(),
		from: { displayName: handover.fromName, steamId: handover.fromId },
		reason: handover.reason,
		to: { displayName: handover.toName, steamId: handover.toId },
	};
}

/** The party with one member's new pings. */
export function withMemberPings(
	party: StoredParty,
	steamId: string,
	pings: RegionPingMap,
	now: number
): StoredParty {
	return {
		...party,
		members: party.members.map((member) =>
			member.steamId === steamId
				? { ...member, pings, pingsAt: new Date(now) }
				: member
		),
	};
}

/** A member's pings count for this long after their browser sent them. */
export const MEMBER_PINGS_MS = 120_000;

/** The member's pings while they are fresh, else null. */
export function memberPings(
	member: Pick<StoredPartyMember, "pings" | "pingsAt">,
	now: number
): RegionPingMap | null {
	const at = member.pingsAt?.getTime();
	return member.pings && at !== undefined && now - at < MEMBER_PINGS_MS
		? member.pings
		: null;
}

export type StoredPartyInvite = {
	displayName: string;
	image: string | null;
	/** The Steam ID of the member who sent it. */
	invitedBy: string;
	sentAt: Date;
	steamId: string;
};

/** A friend's ask to join while the leader's mode is `request`. */
export type StoredPartyRequest = {
	displayName: string;
	image: string | null;
	sentAt: Date;
	steamId: string;
	userId: string;
};

export type StoredParty = {
	_id: string;
	/**
	 * When each member's game client joined the server of the party's
	 * current match (party-arrivals.ts). Missing or null: nobody arrived. A
	 * party save never writes it; only party-arrivals.ts does.
	 */
	arrivals?: StoredPartyArrivals | null;
	/** The code of the invite link. Whoever has it can join. */
	code: string;
	createdAt: Date;
	/** MongoDB removes the party after this time. */
	expiresAt: Date;
	/** The last change of leader. Missing on a party that never had one. */
	handover?: StoredHandover | null;
	/** The Steam IDs of `invites`, so an invited player finds the party. */
	inviteIds: string[];
	invites: StoredPartyInvite[];
	leaderId: string;
	/** The Steam IDs of `members`, so a member finds the party. */
	memberIds: string[];
	members: StoredPartyMember[];
	/**
	 * When each member readied up for the queue (party-ready.ts). A party save
	 * never writes it; only party-ready.ts does.
	 */
	ready?: StoredPartyReady;
	/** Friends waiting for the leader's yes (party-requests.ts). */
	requests?: StoredPartyRequest[];
	selection: QueueSelection;
	updatedAt: Date;
};

/** Letters and digits that are not mistaken for one another. */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const PARTY_CODE_LENGTH = 8;
export const PARTY_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{8}$/;

/** A new invite code, from the system's random source. */
export function newPartyCode(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(PARTY_CODE_LENGTH));
	// 32 letters, so a byte maps onto them without favouring any.
	return Array.from(bytes, (byte) => CODE_ALPHABET[byte % 32]).join("");
}

/**
 * The party without the members who are gone and the invites that ran out,
 * led by its longest-standing member when its leader is gone (a handover
 * the party is told about). Null when nobody is left. `keep` is never
 * dropped: it is the member who asks. `drop` is taken out: a member who left
 * or was removed.
 */
export function pruneParty(
	party: StoredParty,
	now: number,
	keep?: string,
	drop?: string
): StoredParty | null {
	const members = party.members.filter(
		(member) =>
			member.steamId !== drop &&
			(member.steamId === keep ||
				now - member.seenAt.getTime() < MEMBER_GONE_MS)
	);
	if (members.length === 0) {
		return null;
	}
	const invites = party.invites.filter(
		(invite) =>
			now - invite.sentAt.getTime() < INVITE_TTL_MS &&
			!members.some((member) => member.steamId === invite.steamId)
	);
	const stayed = members.find((member) => member.steamId === party.leaderId);
	const leader =
		stayed ??
		[...members].sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime())[0];
	const before = party.members.find(
		(member) => member.steamId === party.leaderId
	);
	return {
		...party,
		handover:
			!stayed && before && leader
				? handoverRecord(before, leader, "left", now)
				: (party.handover ?? null),
		inviteIds: invites.map((invite) => invite.steamId),
		invites,
		leaderId: leader?.steamId ?? party.leaderId,
		memberIds: members.map((member) => member.steamId),
		members,
	};
}

/** True when pruning changed who is in the party or who is invited. */
export function partyChanged(before: StoredParty, after: StoredParty): boolean {
	return (
		before.leaderId !== after.leaderId ||
		before.memberIds.join() !== after.memberIds.join() ||
		before.inviteIds.join() !== after.inviteIds.join()
	);
}

/** True when this member is ready for the queue. The leader always is. */
export function isReady(
	party: Pick<StoredParty, "leaderId" | "ready">,
	member: Pick<StoredPartyMember, "joinedAt" | "steamId">
): boolean {
	const at = party.ready?.[member.steamId];
	return (
		member.steamId === party.leaderId ||
		(at instanceof Date && at.getTime() >= member.joinedAt.getTime())
	);
}

/** The party as one of its members sees it. */
export function publicParty(
	party: StoredParty,
	viewerId: string,
	clearedOf: ReadonlyMap<string, readonly string[]>,
	now: number,
	/** The class each member shows as in the squad lineup, when known. */
	classOf: ReadonlyMap<string, string> = new Map(),
	/** Each member's matchmaking settings; a member without is on defaults. */
	settingsOf: ReadonlyMap<string, MatchmakingSettings> = new Map(),
	/**
	 * When each member's game client joined the server of the party's
	 * current match, ISO 8601 (party-arrivals.ts arrivalTimes).
	 */
	arrivedAt: ReadonlyMap<string, string> = new Map(),
	/** The members who hold a ticket in the queue now. */
	queued: ReadonlySet<string> = new Set()
): Party {
	return {
		code: party.code,
		handover: publicHandover(party, now),
		id: party._id,
		inviteMode:
			settingsOf.get(party.leaderId)?.inviteMode ??
			DEFAULT_MATCHMAKING_SETTINGS.inviteMode,
		members: party.members.map((member) => ({
			arrivedAt: arrivedAt.get(member.steamId) ?? null,
			away:
				member.steamId !== viewerId &&
				now - member.seenAt.getTime() >= MEMBER_AWAY_MS,
			cleared: clearedOf.get(member.steamId) ?? [],
			displayName: member.displayName,
			image: member.image,
			leader: member.steamId === party.leaderId,
			pingLimit: settingsOf.get(member.steamId)?.pingLimit ?? null,
			pings: memberPings(member, now),
			playerClass: classOf.get(member.steamId) ?? null,
			queued: queued.has(member.steamId),
			ready: isReady(party, member),
			steamId: member.steamId,
			wants: member.wants ?? [],
			you: member.steamId === viewerId,
		})),
		pending: party.invites.map((invite) => ({
			displayName: invite.displayName,
			image: invite.image,
			sentAt: invite.sentAt.toISOString(),
			steamId: invite.steamId,
			// Only a yes or no: who sent an invite is not shown to the party.
			yours: invite.invitedBy === viewerId,
		})),
		requests: openRequests(party, now).map((request) => ({
			displayName: request.displayName,
			image: request.image,
			sentAt: request.sentAt.toISOString(),
			steamId: request.steamId,
		})),
		selection: party.selection,
	};
}

/** The join requests that still stand, of players not in the party. */
export function openRequests(
	party: Pick<StoredParty, "memberIds" | "requests">,
	now: number
): StoredPartyRequest[] {
	return (party.requests ?? []).filter(
		(request) =>
			now - request.sentAt.getTime() < INVITE_TTL_MS &&
			!party.memberIds.includes(request.steamId)
	);
}

/** An invite as the invited player sees it, or undefined when it ran out. */
export function publicInvite(
	party: StoredParty,
	steamId: string,
	now: number
): PartyInvite | undefined {
	const invite = party.invites.find((entry) => entry.steamId === steamId);
	if (!invite || now - invite.sentAt.getTime() >= INVITE_TTL_MS) {
		return;
	}
	const from =
		party.members.find((member) => member.steamId === invite.invitedBy) ??
		party.members.find((member) => member.steamId === party.leaderId);
	if (!from) {
		return;
	}
	return {
		from: {
			displayName: from.displayName,
			image: from.image,
			steamId: from.steamId,
		},
		members: party.members.length,
		partyId: party._id,
		sentAt: invite.sentAt.toISOString(),
	};
}

/** A run a game server reported for a player, as far as clears need it. */
export type ClearRow = {
	completed?: unknown;
	map?: unknown;
	missionId?: unknown;
	mode?: unknown;
	playlistId?: unknown;
	stars?: unknown;
	/** When the run was last reported: the round it belongs to. */
	syncedAt?: unknown;
};

/** What a player cleared: in each entry's current round, and only before it. */
export interface EntryClears {
	before: string[];
	cleared: string[];
}

/** The time of a run's report, or null when the row has none. */
function clearTime(row: ClearRow): number | null {
	if (row.syncedAt instanceof Date) {
		return row.syncedAt.getTime();
	}
	if (typeof row.syncedAt === "string") {
		const at = Date.parse(row.syncedAt);
		return Number.isNaN(at) ? null : at;
	}
	return null;
}

/** True when a reported run clears this entry, whatever the round. */
function rowClears(row: ClearRow, entry: PlaylistEntry): boolean {
	const expedition = row.mode === "expedition";
	const playlistId =
		typeof row.playlistId === "string"
			? row.playlistId
			: (expedition && "expeditions") || "missions";
	const stars = typeof row.stars === "number" ? row.stars : 0;
	const done = row.completed === true || (expedition && stars >= 1);
	if (!done || entryPlaylistId(entry.id) !== playlistId) {
		return false;
	}
	const mission =
		typeof row.missionId === "string" ? row.missionId.toLowerCase() : "";
	const sameMission =
		entry.popfile !== null && missionKey(entry.popfile) === mission;
	// An Expedition is a map, whatever wave file it runs.
	const sameMap = entry.mode === "expedition" && entry.mapId === row.map;
	return sameMission || sameMap;
}

/**
 * The entries a player has cleared, from the runs the game servers reported.
 * A mission counts once it was completed on the entry's playlist. An
 * Expedition never ends, so it counts from its first star. A run from before
 * playlists counts for the playlist of its mode.
 *
 * With `roundStarts` (rotation-clears.ts), a mission that came back in
 * rotation counts as cleared only for a run reported in its current round; a
 * clear from an earlier round goes in `before`. A run with no report time
 * counts as an earlier round.
 */
export function entryClears(
	rows: readonly ClearRow[],
	entries: readonly PlaylistEntry[],
	roundStarts?: ReadonlyMap<string, number>
): EntryClears {
	const cleared = new Set<string>();
	const before = new Set<string>();
	for (const row of rows) {
		const at = clearTime(row);
		for (const entry of entries) {
			if (cleared.has(entry.id) || !rowClears(row, entry)) {
				continue;
			}
			const start = roundStarts?.get(entry.id);
			if (start === undefined || (at !== null && at >= start)) {
				cleared.add(entry.id);
			} else {
				before.add(entry.id);
			}
		}
	}
	const ids = (set: Set<string>) =>
		entries.filter((entry) => set.has(entry.id)).map(({ id }) => id);
	return {
		before: ids(new Set([...before].filter((id) => !cleared.has(id)))),
		cleared: ids(cleared),
	};
}
