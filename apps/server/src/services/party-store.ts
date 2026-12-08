import { ANY_MISSION } from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { dropArrivals } from "../party-arrivals";
import { idleLeadSuccessor, withLeader } from "../party-lead";
import {
	newPartyCode,
	PARTIES,
	PARTY_TTL_MS,
	partyChanged,
	pruneParty,
	SEEN_WRITE_MS,
	type StoredParty,
	type StoredPartyMember,
} from "../party-rules";
import type { Database } from "./database";
import { type PartyPlayer, rateGate, refused } from "./party-model";
import type { Queue } from "./queue";

function partyCollection(db: Db) {
	return db.collection<StoredParty>(PARTIES);
}

/** The party as a member who joins now. */
export function asMember(player: PartyPlayer, now: number): StoredPartyMember {
	return {
		activeAt: new Date(now),
		displayName: player.displayName,
		image: player.image,
		joinedAt: new Date(now),
		seenAt: new Date(now),
		steamId: player.steamId,
		userId: player.userId,
		wants: [],
	};
}

/** The key of a party's tickets in the queue: none for one player. */
export function queueParty(party: StoredParty) {
	return party.members.length > 1 ? party._id : null;
}

export function leaderOnly(party: StoredParty, player: PartyPlayer) {
	return party.leaderId === player.steamId
		? Effect.void
		: refused(403, "Only the party leader can do that");
}

/**
 * The party documents and the steps every party change is made of. A party
 * lives in one document: every change reads it, changes it and writes it
 * back, one change at a time (the caller holds the one permit).
 */
export function makePartyStore(
	database: Database["Service"],
	queue: Queue["Service"]
) {
	let indexed = false;

	const parties = <A>(
		query: (collection: ReturnType<typeof partyCollection>) => Promise<A>
	) => database.run((db) => query(partyCollection(db)));

	const ensureIndexes = Effect.gen(function* () {
		if (indexed) {
			return;
		}
		yield* parties(async (collection) => {
			await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
			await collection.createIndex({ memberIds: 1 });
			await collection.createIndex({ inviteIds: 1 });
			await collection.createIndex({ code: 1 }, { unique: true });
		});
		yield* database.run((db) =>
			db.collection("renown_run_sessions").createIndex({ steamId: 1 })
		);
		indexed = true;
	});

	// The arrivals are left out: only party-arrivals.ts writes them, so a
	// save of a party read a moment ago never puts an older record back.
	const save = (party: StoredParty, now: number) => {
		const { _id, arrivals: _arrivals, ...fields } = party;
		return parties((collection) =>
			collection.updateOne(
				{ _id },
				{
					$set: {
						...fields,
						expiresAt: new Date(now + PARTY_TTL_MS),
						updatedAt: new Date(now),
					},
				},
				{ upsert: true }
			)
		);
	};

	const remove = (party: StoredParty) =>
		parties((collection) => collection.deleteOne({ _id: party._id }));

	/** A notification (notification-producers.ts): it never fails a change. */
	const tell = (run: (db: Db) => Promise<unknown>) =>
		database.run(run).pipe(Effect.ignore);

	/** The arrivals of members who left the party go with them. */
	const dropArrivalsOf = (partyId: string, steamIds: readonly string[]) =>
		database.run((db) => dropArrivals(db, partyId, steamIds));

	/** Stops the queue of everyone who was in the party a moment ago. */
	const stopQueueOf = (party: StoredParty) =>
		queue.dequeue(party.memberIds, party._id);

	/** The party with the invite to this player taken back. */
	const withoutInvite = (party: StoredParty, steamId: string): StoredParty => {
		const invites = party.invites.filter((entry) => entry.steamId !== steamId);
		return {
			...party,
			inviteIds: invites.map((entry) => entry.steamId),
			invites,
		};
	};

	/**
	 * The party after a leader who is away handed the lead on. Only while
	 * the party is not in the queue: a handover stops it.
	 */
	const passIdleLead = (party: StoredParty, now: number) =>
		Effect.gen(function* () {
			const successor = idleLeadSuccessor(party, now);
			if (!successor) {
				return party;
			}
			const detail = yield* queue.detail(party.leaderId);
			return detail.queue ? party : withLeader(party, successor, "away", now);
		});

	/**
	 * The party of a player after the members who are gone were dropped and
	 * a leader who is away handed the lead on, or null for a player without
	 * one. It notes that the player was here, and active unless `idle`. Call
	 * it one at a time.
	 */
	const load = (player: PartyPlayer, now: number, idle = false) =>
		Effect.gen(function* () {
			const stored = yield* parties((collection) =>
				collection.findOne({ memberIds: player.steamId })
			);
			if (!stored) {
				return null;
			}
			const before = stored.members.find(
				(member) => member.steamId === player.steamId
			);
			const stale =
				!before ||
				now - before.seenAt.getTime() >= SEEN_WRITE_MS ||
				before.displayName !== player.displayName ||
				before.image !== player.image;
			const touched: StoredParty = {
				...stored,
				members: stored.members.map((member) =>
					member.steamId === player.steamId
						? {
								...member,
								// An idle browser keeps the last active time.
								activeAt: idle
									? (member.activeAt ?? member.seenAt)
									: new Date(now),
								displayName: player.displayName,
								image: player.image,
								seenAt: new Date(now),
							}
						: member
				),
			};
			const pruned = pruneParty(touched, now, player.steamId);
			if (!pruned) {
				yield* remove(stored);
				return null;
			}
			const party = yield* passIdleLead(pruned, now);
			if (partyChanged(stored, party)) {
				yield* stopQueueOf(stored);
				yield* dropArrivalsOf(
					party._id,
					stored.memberIds.filter((id) => !party.memberIds.includes(id))
				);
				yield* save(party, now);
			} else if (stale) {
				yield* save(party, now);
			}
			return party;
		});

	/** The player's party, or a refusal for a player without one. */
	const loadOwn = (player: PartyPlayer, now: number) =>
		Effect.flatMap(load(player, now), (party) =>
			party ? Effect.succeed(party) : refused(404, "You are not in a party")
		);

	/** The player's party, made now when there is none. */
	const loadOrCreate = (player: PartyPlayer, now: number) =>
		Effect.gen(function* () {
			const existing = yield* load(player, now);
			if (existing) {
				return existing;
			}
			yield* ensureIndexes;
			const party: StoredParty = {
				_id: crypto.randomUUID(),
				code: newPartyCode(),
				createdAt: new Date(now),
				expiresAt: new Date(now + PARTY_TTL_MS),
				inviteIds: [],
				invites: [],
				leaderId: player.steamId,
				memberIds: [player.steamId],
				members: [asMember(player, now)],
				selection: ANY_MISSION,
				updatedAt: new Date(now),
			};
			yield* save(party, now);
			return party;
		});

	/** Takes a member out. The party goes when nobody is left. */
	const withoutMember = (party: StoredParty, steamId: string, now: number) =>
		Effect.gen(function* () {
			yield* stopQueueOf(party);
			const rest = pruneParty(party, now, undefined, steamId);
			if (rest) {
				yield* dropArrivalsOf(
					party._id,
					party.memberIds.filter((id) => !rest.memberIds.includes(id))
				);
				yield* save(rest, now);
			} else {
				yield* remove(party);
			}
		});

	return {
		database,
		/** When each player tried codes, sent invites, pings and suggestions. */
		gates: {
			codes: rateGate(),
			invites: rateGate(),
			pings: rateGate(),
			wants: rateGate(),
		},
		load,
		loadOrCreate,
		loadOwn,
		parties,
		queue,
		save,
		stopQueueOf,
		tell,
		withoutInvite,
		withoutMember,
	};
}

export type PartyStore = ReturnType<typeof makePartyStore>;
