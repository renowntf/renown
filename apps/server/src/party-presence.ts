import type { Db } from "mongodb";

import {
	MEMBER_AWAY_MS,
	MEMBER_GONE_MS,
	type StoredParty,
} from "./party-rules";

// Party members who play in TF2 with no site open. A member's site asks for
// the party every few seconds, and one whose site has not asked for five
// minutes is out of it (party-rules.ts pruneParty). A mission takes longer
// than that, and TF2 closes the end screen's browser when it starts, so
// after one run the squad's party was one merc (#221). A game server that
// still syncs a member says they are around: they show as away, not gone.

/**
 * The party with the members a game server synced lately (`syncedAt`, by
 * Steam ID) seen then, though never later than an away member is: a site
 * that asks is what makes them here.
 */
export function withPlaying(
	party: StoredParty,
	syncedAt: ReadonlyMap<string, number>,
	now: number
): StoredParty {
	return {
		...party,
		members: party.members.map((member) => {
			const synced = syncedAt.get(member.steamId);
			const seen =
				synced === undefined ? 0 : Math.min(synced, now - MEMBER_AWAY_MS);
			return seen > member.seenAt.getTime()
				? { ...member, seenAt: new Date(seen) }
				: member;
		}),
	};
}

/**
 * The party as `pruneParty` should read it: a member whose site is gone but
 * who is on a game server counts as seen by it. It asks the database only
 * when such a member is about to be dropped.
 */
export async function keepPlaying(
	db: Db,
	party: StoredParty,
	now: number
): Promise<StoredParty> {
	const quiet = party.members
		.filter((member) => now - member.seenAt.getTime() >= MEMBER_GONE_MS)
		.map((member) => member.steamId);
	if (quiet.length === 0) {
		return party;
	}
	const rows = await db
		.collection<{ steamId: string; syncedAt: Date }>("renown_server_progress")
		.find({
			steamId: { $in: quiet },
			syncedAt: { $gt: new Date(now - MEMBER_GONE_MS) },
		})
		.limit(quiet.length * 4)
		.toArray();
	const syncedAt = new Map<string, number>();
	for (const row of rows) {
		const at = row.syncedAt.getTime();
		syncedAt.set(row.steamId, Math.max(at, syncedAt.get(row.steamId) ?? 0));
	}
	return withPlaying(party, syncedAt, now);
}
