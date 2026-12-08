import type { PlaylistId } from "@renown/game-data";
import { ANY_MISSION } from "@renown/game-data";
import { Effect } from "effect";

import { fitSelection } from "../party-fit";
import { MEMBER_AWAY_MS, memberPings, type StoredParty } from "../party-rules";
import { serversClosed } from "../play-gate";
import { type PartyPlayer, refused } from "./party-model";
import type { PartyKit } from "./party-reads";
import { asMember, leaderOnly, queueParty } from "./party-store";

/**
 * What the API does for a party after a run (post-match): queue the party
 * again for one playlist, and put the mercs who readied up in a lobby
 * together as one party. Both go through the same steps and checks as the
 * leader's Find a game and a join.
 */
export function makePartyRequeue(kit: PartyKit) {
	const { change, queue, save } = kit;

	/**
	 * Queues the player's party (or the player alone) again for `playlistId`,
	 * any mission of it, as the leader's Find a game does: the leader only,
	 * everyone here, the party's size rules, each member's ping limit and
	 * the queue's own checks (cooldowns, servers up). A member counts as here
	 * while the site has them (45 s) or, after a run, while a game server
	 * still has them (`present`).
	 */
	const requeue = (
		player: PartyPlayer,
		playlistId: PlaylistId,
		present: ReadonlySet<string> = new Set()
	) =>
		change(player, (now) =>
			Effect.gen(function* () {
				if (!player.mayQueue) {
					return yield* serversClosed();
				}
				const party = yield* kit.loadOrCreate(player, now);
				yield* leaderOnly(party, player);
				const away = party.members.find(
					(member) =>
						now - member.seenAt.getTime() >= MEMBER_AWAY_MS &&
						!present.has(member.steamId)
				);
				if (away) {
					return yield* refused(
						409,
						`${away.displayName} is away. Wait for them or remove them from the party.`
					);
				}
				const fitted = fitSelection(
					{ entryIds: [], playlistIds: [playlistId] },
					yield* kit.currentStates(now),
					party.members.length
				);
				if (!fitted.ok) {
					return yield* refused(409, fitted.reason);
				}
				const settings = yield* kit.settingsFor(party.memberIds);
				const members = [...party.members]
					.sort(
						(a, b) =>
							Number(b.steamId === party.leaderId) -
							Number(a.steamId === party.leaderId)
					)
					.map((member) => ({
						...member,
						pingLimit: settings.get(member.steamId)?.pingLimit ?? null,
						pings: memberPings(member, now),
					}));
				yield* queue.enqueue(player.steamId, members, {
					// Any mission of the playlist, as Queue again promises.
					entryIds: [],
					joinInProgress: party.selection.joinInProgress !== false,
					partyId: queueParty(party),
					playlistIds: fitted.playlistIds,
				});
			})
		);

	/**
	 * Puts `leader` and `members` in one party, the leader leading. Each
	 * leaves the party they were in (that party's queue stops, as when anyone
	 * leaves) and their own queue, without a decline: the caller leaves out a
	 * merc whose match is ready. A leader already leading exactly these mercs
	 * keeps their party.
	 */
	const assemble = (leader: PartyPlayer, members: readonly PartyPlayer[]) =>
		change(leader, (now) =>
			Effect.gen(function* () {
				const everyone = [leader, ...members];
				const wanted = new Set(everyone.map((player) => player.steamId));
				const current = yield* kit.load(leader, now, true);
				if (
					current &&
					current.leaderId === leader.steamId &&
					current.memberIds.length === wanted.size &&
					current.memberIds.every((id) => wanted.has(id))
				) {
					return;
				}
				for (const player of everyone) {
					const party = yield* kit.load(player, now, true);
					if (party) {
						yield* kit.withoutMember(party, player.steamId, now);
					}
				}
				yield* queue.dequeue([...wanted], null);
				// A new party of the leader, then the others in the order given.
				const base = yield* kit.loadOrCreate(leader, now);
				const formed: StoredParty = {
					...base,
					memberIds: everyone.map((player) => player.steamId),
					// One after another, so the longest-standing member after
					// the leader is the first who readied.
					members: everyone.map((player, index) =>
						asMember(player, now + index)
					),
					selection: ANY_MISSION,
				};
				yield* save(formed, now);
			})
		);

	return { assemble, requeue };
}
