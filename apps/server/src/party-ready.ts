import type { Db } from "mongodb";

import { isReady, PARTIES, type StoredParty } from "./party-rules";

// Ready up: PartyMember `ready` in the party answer. The leader starts the
// queue once every other member said they are ready; the leader counts as
// ready, as they press the button. It is kept on the party document. Only
// these functions write it; a party save leaves it alone (party-store.ts),
// so a save of a party read a moment ago never undoes a ready up.
//
// It counts for one match. Set: the member's own button, and the post-match
// lobby they readied up in. Taken back: the member's own button, the party's
// match being found (queue-seats.ts), and the member leaving the queue on
// their own (queue-tickets.ts). A member who left the party and came back
// joined after their old ready up, so it no longer counts.

/** When each member said they are ready, by Steam ID. Null: taken back. */
export type StoredPartyReady = Record<string, Date | null>;

type ReadyParty = Pick<StoredParty, "leaderId" | "members" | "ready">;

/**
 * Why the party cannot queue yet, naming who is not ready, or null when
 * everyone is. `present` counts as ready: mercs the run they just played
 * together is queued again for (party-requeue.ts).
 */
export function notReadyRefusal(
	party: ReadyParty,
	present: ReadonlySet<string> = new Set()
): string | null {
	const names = party.members
		.filter(
			(member) => !(isReady(party, member) || present.has(member.steamId))
		)
		.map((member) => member.displayName);
	const last = names.pop();
	if (last === undefined) {
		return null;
	}
	return names.length > 0
		? `${names.join(", ")} and ${last} are not ready. Everyone has to ready up before the party can queue.`
		: `${last} is not ready. Everyone has to ready up before the party can queue.`;
}

/** Notes that these members are ready since `at`, or with null no longer. */
export async function markReady(
	db: Db,
	partyId: string,
	steamIds: readonly string[],
	at: Date | null
): Promise<void> {
	if (steamIds.length === 0) {
		return;
	}
	await db
		.collection<StoredParty>(PARTIES)
		.updateOne(
			{ _id: partyId },
			{ $set: Object.fromEntries(steamIds.map((id) => [`ready.${id}`, at])) }
		);
}
