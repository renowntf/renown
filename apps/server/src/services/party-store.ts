import { ANY_MISSION } from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { closeForOthers } from "../events/streams";
import { closePartyInvite, notifyPartyAway } from "../notification-producers";
import { dropArrivals } from "../party-arrivals";
import { idleLeadSuccessor, withLeader } from "../party-lead";
import { keepPlaying } from "../party-presence";
import { markReady } from "../party-ready";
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
import { makePartyNews } from "../queue-push";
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
	/** The mercs to tell about the change that runs now. */
	const news = makePartyNews();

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

	// The arrivals and the ready ups are left out: only party-arrivals.ts and
	// party-ready.ts write them, so a save of a party read a moment ago never
	// puts an older record back.
	const write = (party: StoredParty, now: number) => {
		const { _id, arrivals: _arrivals, ready: _ready, ...fields } = party;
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

	/** A notification (notification-producers.ts): it never fails a change. */
	const tell = (run: (db: Db) => Promise<unknown>) =>
		database.run(run).pipe(Effect.ignore);

	/** Tells the members who were dropped for being away too long (#791). */
	const tellAway = (before: StoredParty, after: StoredParty, now: number) =>
		tell(async (db) => {
			for (const steamId of before.memberIds) {
				if (!after.memberIds.includes(steamId)) {
					await notifyPartyAway(
						db,
						{ partyId: before._id, steamId },
						new Date(now)
					);
				}
			}
		});

	/** Saves a party and tells its members and the mercs it invites. */
	const save = (party: StoredParty, now: number) =>
		Effect.tap(write(party, now), () =>
			Effect.sync(() => {
				closeForOthers(`party:${party._id}`, party.memberIds);
				news.note([...party.memberIds, ...party.inviteIds]);
			})
		);

	/** Removes a party, and takes back the invites it still has out. */
	const remove = (party: StoredParty, now: number) =>
		Effect.gen(function* () {
			yield* parties((collection) => collection.deleteOne({ _id: party._id }));
			closeForOthers(`party:${party._id}`, []);
			news.note([...party.memberIds, ...party.inviteIds]);
			for (const steamId of party.inviteIds) {
				yield* tell((db) =>
					closePartyInvite(db, steamId, party._id, new Date(now))
				);
			}
		});

	/** The arrivals of members who left the party go with them. */
	const dropArrivalsOf = (partyId: string, steamIds: readonly string[]) =>
		database.run((db) => dropArrivals(db, partyId, steamIds));

	/** Notes that members are ready for the queue, or with null not. */
	const noteReady = (
		partyId: string,
		steamIds: readonly string[],
		at: Date | null
	) => database.run((db) => markReady(db, partyId, steamIds, at));

	/**
	 * Takes the members who are in `before` and no longer in `after` out of
	 * the queue, with their arrivals. The others keep their place in line.
	 */
	const letGo = (before: StoredParty, after: StoredParty) =>
		Effect.gen(function* () {
			const gone = before.memberIds.filter(
				(id) => !after.memberIds.includes(id)
			);
			if (gone.length > 0) {
				yield* queue.dequeue(gone, null);
				yield* dropArrivalsOf(after._id, gone);
				news.note(gone);
			}
		});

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

	/** A party read a moment ago without the members who are gone. */
	const standing = (stored: StoredParty | null, now: number) =>
		stored
			? Effect.map(
					database.run((db) => keepPlaying(db, stored, now)),
					(party) => pruneParty(party, now)
				)
			: Effect.succeed(null);

	/**
	 * Whether the leader is in the queue. It only looks: were it to count as
	 * the leader's own ask, the others' browsers would keep a place in the
	 * queue for somebody who is not there (#411). A leader in a hidden tab,
	 * which asks once a minute, keeps theirs by matchmaking-line.ts.
	 */
	const leaderQueued = ({ leaderId }: StoredParty) =>
		Effect.map(queue.queued([leaderId]), (queued) => queued.has(leaderId));

	/**
	 * The party after a leader who is away handed the lead on. Only while
	 * the leader is not in the queue: there they just wait for the match.
	 */
	const passIdleLead = (party: StoredParty, now: number) =>
		Effect.gen(function* () {
			const successor = idleLeadSuccessor(party, now);
			if (!successor) {
				return party;
			}
			return (yield* leaderQueued(party))
				? party
				: withLeader(party, successor, "away", now);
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
			// A member who plays in TF2 with no site open is away, not gone.
			const playing = yield* database.run((db) =>
				keepPlaying(db, touched, now)
			);
			const pruned = pruneParty(playing, now, player.steamId);
			if (!pruned) {
				yield* remove(stored, now);
				return null;
			}
			const party = yield* passIdleLead(pruned, now);
			if (partyChanged(stored, party)) {
				yield* letGo(stored, party);
				yield* save(party, now);
				yield* tellAway(stored, party, now);
			} else if (stale) {
				// Only that the player was here: nobody needs to hear it.
				yield* write(party, now);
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

	/**
	 * Takes a member out of the party and the queue. The others stay in line.
	 * The party goes when nobody is left.
	 */
	const withoutMember = (party: StoredParty, steamId: string, now: number) =>
		Effect.gen(function* () {
			const rest = pruneParty(party, now, undefined, steamId);
			if (rest) {
				yield* letGo(party, rest);
				yield* save(rest, now);
			} else {
				yield* stopQueueOf(party);
				yield* remove(party, now);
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
		news,
		noteReady,
		parties,
		queue,
		save,
		standing,
		stopQueueOf,
		tell,
		tellAway,
		withoutInvite,
		withoutMember,
		write,
	};
}

export type PartyStore = ReturnType<typeof makePartyStore>;
