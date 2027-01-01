import type {
	FriendsAnswer,
	PartyStatus,
	PlaylistId,
	QueueSelection,
	RegionPingMap,
	TfClassId,
} from "@renown/game-data";
import { Context, Effect, Layer, Semaphore } from "effect";

import type { DatabaseError } from "../errors";
import { Database } from "./database";
import { makePartyActions } from "./party-actions";
import { makeFriendsList } from "./party-friends";
import { makePartyJoins } from "./party-joins";
import type { Failure, PartyJoin, PartyPlayer, StatusAsk } from "./party-model";
import { makePartyReads } from "./party-reads";
import { makePartyRequeue } from "./party-requeue";
import { makePartyStore } from "./party-store";
import { Queue } from "./queue";

export {
	type PartyJoin,
	type PartyPlayer,
	partyTuning,
	type StatusAsk,
} from "./party-model";

/**
 * Parties: up to ten players who queue together (more than six only for a
 * Big Squad window, party-fit.ts). A player is in one party at
 * most. The leader picks the missions and starts the queue; the other
 * members suggest missions to the leader (party-lead.ts). A leader who is
 * away while the party waits hands the lead to a member who is here. Any
 * member can invite a Steam friend or leave.
 *
 * Every member readies up before the leader can start the queue
 * (party-ready.ts). The leader stops it for everyone; a member who leaves
 * the queue or the party leaves alone, and the others stay in line.
 *
 * A party lives in one document. Every change reads it, changes it and
 * writes it back, one change at a time (party-store.ts). That holds for one
 * API process, as for the queue.
 *
 * Nobody joins a party while it is in the queue: only the leader stops it
 * for everyone (#142). A join request the leader accepts stops it, as the
 * slots the queue held were for a smaller party.
 */
export class Parties extends Context.Service<
	Parties,
	{
		/** The leader lets a friend who asked to join in (`accept`), or not. */
		/**
		 * After a run: puts `leader` and `members` in one party, the leader
		 * leading (party-requeue.ts).
		 */
		assemble(
			leader: PartyPlayer,
			members: readonly PartyPlayer[]
		): Effect.Effect<PartyStatus, Failure>;
		answerRequest(
			player: PartyPlayer,
			steamId: string,
			accept: boolean
		): Effect.Effect<PartyStatus, Failure>;
		create(player: PartyPlayer): Effect.Effect<PartyStatus, Failure>;
		decline(
			player: PartyPlayer,
			partyId: string
		): Effect.Effect<PartyStatus, Failure>;
		/** The player's Steam friends and who of them can be invited. */
		friends(player: PartyPlayer): Effect.Effect<FriendsAnswer, DatabaseError>;
		invite(
			player: PartyPlayer,
			steamId: string
		): Effect.Effect<PartyStatus, Failure>;
		join(
			player: PartyPlayer,
			target: PartyJoin
		): Effect.Effect<PartyStatus, Failure>;
		/**
		 * Removes a member, or takes back the invite to that player. With
		 * `inviteOnly` a player who is a member by now stays in the party.
		 */
		kick(
			player: PartyPlayer,
			steamId: string,
			inviteOnly: boolean
		): Effect.Effect<PartyStatus, Failure>;
		leave(player: PartyPlayer): Effect.Effect<PartyStatus, Failure>;
		/** Sets the class the player shows as in the squad lineup. */
		pickClass(
			player: PartyPlayer,
			classId: TfClassId
		): Effect.Effect<PartyStatus, Failure>;
		promote(
			player: PartyPlayer,
			steamId: string
		): Effect.Effect<PartyStatus, Failure>;
		select(
			player: PartyPlayer,
			selection: QueueSelection
		): Effect.Effect<PartyStatus, Failure>;
		/**
		 * The player's latest ping to each region, for their party and their
		 * queue ticket. One report per PING_REPORT_GAP_MS at most.
		 */
		notePings(
			player: PartyPlayer,
			pings: RegionPingMap
		): Effect.Effect<PartyStatus, Failure>;
		/** The member is ready for the queue (`on`), or no longer. */
		ready(
			player: PartyPlayer,
			on: boolean
		): Effect.Effect<PartyStatus, Failure>;
		/**
		 * After a run: queues the player's party (or the player) again for one
		 * playlist, as Find a game does. `present` counts as here: mercs a
		 * game server still has (party-requeue.ts).
		 */
		requeue(
			player: PartyPlayer,
			playlistId: PlaylistId,
			present?: ReadonlySet<string>
		): Effect.Effect<PartyStatus, Failure>;
		/** Starts the queue; `pings` are the leader's latest, when sent. */
		startQueue(
			player: PartyPlayer,
			pings?: RegionPingMap | null
		): Effect.Effect<PartyStatus, Failure>;
		/** The party, the invites and the queue of a player. */
		status(
			player: PartyPlayer,
			ask?: StatusAsk
		): Effect.Effect<PartyStatus, DatabaseError>;
		/** The leader stops the party's queue; a member leaves it alone. */
		stopQueue(player: PartyPlayer): Effect.Effect<PartyStatus, Failure>;
		/** Suggests a mission to the leader (`on`), or takes it back. */
		want(
			player: PartyPlayer,
			entryId: string,
			on: boolean
		): Effect.Effect<PartyStatus, Failure>;
	}
>()("renown/server/Parties") {
	static readonly layer = Layer.effect(
		Parties,
		Effect.gen(function* () {
			const store = makePartyStore(yield* Database, yield* Queue);
			const reads = makePartyReads(store, yield* Semaphore.make(1));
			const kit = { ...store, ...reads };
			return Parties.of({
				...makePartyActions(kit),
				...makePartyJoins(kit),
				...makePartyRequeue(kit),
				friends: makeFriendsList(kit),
				status: reads.status,
			});
		})
	);
}
