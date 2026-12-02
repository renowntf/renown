import type {
	Party,
	PartyInvite,
	PlaylistEntry,
	QueueSelection,
} from "@renown/game-data";
import { entryPlaylistId, missionKey } from "@renown/game-data";

// The rules of a party as pure functions: who is in it, who leads it, which
// invites still stand, and what its members see. Nothing here reads the
// database or the clock.

/** A member whose browser did not ask for this long shows as away. */
export const MEMBER_AWAY_MS = 45_000;
/** A member whose browser did not ask for this long is out of the party. */
export const MEMBER_GONE_MS = 300_000;
/** An invite nobody answered stands for this long. */
export const INVITE_TTL_MS = 600_000;
/** A party nobody looked at is removed after this long. */
export const PARTY_TTL_MS = 12 * 3_600_000;
/** A member's last-seen time is written at most this often. */
export const SEEN_WRITE_MS = 15_000;

export type StoredPartyMember = {
	displayName: string;
	image: string | null;
	joinedAt: Date;
	seenAt: Date;
	steamId: string;
	userId: string;
};

export type StoredPartyInvite = {
	displayName: string;
	image: string | null;
	/** The Steam ID of the member who sent it. */
	invitedBy: string;
	sentAt: Date;
	steamId: string;
};

export type StoredParty = {
	_id: string;
	/** The code of the invite link. Whoever has it can join. */
	code: string;
	createdAt: Date;
	/** MongoDB removes the party after this time. */
	expiresAt: Date;
	/** The Steam IDs of `invites`, so an invited player finds the party. */
	inviteIds: string[];
	invites: StoredPartyInvite[];
	leaderId: string;
	/** The Steam IDs of `members`, so a member finds the party. */
	memberIds: string[];
	members: StoredPartyMember[];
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
 * led by its longest-standing member when its leader is gone. Null when
 * nobody is left. `keep` is never dropped: it is the member who asks.
 */
export function pruneParty(
	party: StoredParty,
	now: number,
	keep?: string
): StoredParty | null {
	const members = party.members.filter(
		(member) =>
			member.steamId === keep || now - member.seenAt.getTime() < MEMBER_GONE_MS
	);
	if (members.length === 0) {
		return null;
	}
	const invites = party.invites.filter(
		(invite) =>
			now - invite.sentAt.getTime() < INVITE_TTL_MS &&
			!members.some((member) => member.steamId === invite.steamId)
	);
	const leader =
		members.find((member) => member.steamId === party.leaderId) ??
		[...members].sort(
			(a, b) => a.joinedAt.getTime() - b.joinedAt.getTime()
		)[0];
	return {
		...party,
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

/** The party as one of its members sees it. */
export function publicParty(
	party: StoredParty,
	viewerId: string,
	clearedOf: ReadonlyMap<string, readonly string[]>,
	now: number
): Party {
	return {
		code: party.code,
		id: party._id,
		members: party.members.map((member) => ({
			away:
				member.steamId !== viewerId &&
				now - member.seenAt.getTime() >= MEMBER_AWAY_MS,
			cleared: clearedOf.get(member.steamId) ?? [],
			displayName: member.displayName,
			image: member.image,
			leader: member.steamId === party.leaderId,
			steamId: member.steamId,
			you: member.steamId === viewerId,
		})),
		pending: party.invites.map((invite) => ({
			displayName: invite.displayName,
			image: invite.image,
			sentAt: invite.sentAt.toISOString(),
			steamId: invite.steamId,
		})),
		selection: party.selection,
	};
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
};

/**
 * The entries a player has cleared, from the runs the game servers reported.
 * A mission counts once it was completed on the entry's playlist. An
 * Expedition never ends, so it counts from its first star. A run from before
 * playlists counts for the playlist of its mode.
 */
export function clearedEntries(
	rows: readonly ClearRow[],
	entries: readonly PlaylistEntry[]
): string[] {
	const cleared = new Set<string>();
	for (const row of rows) {
		const expedition = row.mode === "expedition";
		const playlistId =
			typeof row.playlistId === "string"
				? row.playlistId
				: (expedition && "expeditions") || "missions";
		const stars = typeof row.stars === "number" ? row.stars : 0;
		const done = row.completed === true || (expedition && stars >= 1);
		if (!done) {
			continue;
		}
		const mission =
			typeof row.missionId === "string" ? row.missionId.toLowerCase() : "";
		for (const entry of entries) {
			if (cleared.has(entry.id) || entryPlaylistId(entry.id) !== playlistId) {
				continue;
			}
			const sameMission =
				entry.popfile !== null && missionKey(entry.popfile) === mission;
			// An Expedition is a map, whatever wave file it runs.
			const sameMap = entry.mode === "expedition" && entry.mapId === row.map;
			if (sameMission || sameMap) {
				cleared.add(entry.id);
			}
		}
	}
	return entries.filter((entry) => cleared.has(entry.id)).map(({ id }) => id);
}
