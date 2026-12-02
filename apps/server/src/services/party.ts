import type {
	FriendsAnswer,
	PartyStatus,
	PlaylistEntry,
	QueueSelection,
	SteamFriend,
} from "@renown/game-data";
import {
	ANY_MISSION,
	getPlaylistStates,
	PARTY_MAX_INVITES,
	PARTY_MAX_MEMBERS,
	resolveSelection,
} from "@renown/game-data";
import { Clock, Context, Effect, Layer, Semaphore } from "effect";

import { ApiError, type DatabaseError } from "../errors";
import {
	type ClearRow,
	clearedEntries,
	MEMBER_AWAY_MS,
	newPartyCode,
	PARTY_TTL_MS,
	partyChanged,
	pruneParty,
	publicInvite,
	publicParty,
	SEEN_WRITE_MS,
	type StoredParty,
	type StoredPartyMember,
} from "../party-rules";
import { readFriendIds, readSummaries } from "../steam-friends";
import { readRenownConfig } from "../store";
import { Database } from "./database";
import { Queue, type QueuePlayer } from "./queue";

const PARTIES = "renown_parties";

/** The limits of parties, as an object so that tests can change them. */
export const partyTuning = {
	/** A player's cleared missions are read again after this long. */
	clearedMs: 30_000,
	/** A player can send this many invites in ten minutes. */
	invitesPerWindow: 20,
	/** A player can try this many invite codes in a minute. */
	codesPerMinute: 12,
};
const INVITE_WINDOW_MS = 600_000;
const CODE_WINDOW_MS = 60_000;
/** How many friends one answer lists. Steam names 100 accounts per call. */
const LISTED_FRIENDS = 100;
/** Above this many remembered players the old entries are dropped. */
const MEMORY = 2000;

/** The signed-in player behind a party request. */
export type PartyPlayer = QueuePlayer & {
	image: string | null;
	/** False before the servers open: the player can party up but not queue. */
	mayQueue: boolean;
};

export type PartyJoin = { code: string } | { partyId: string };

type Failure = ApiError | DatabaseError;

function refused(status: number, message: string) {
	return Effect.fail(new ApiError({ message, status }));
}

const FRIEND_STATUS_ORDER = ["in_tf2", "online", "away", "offline"] as const;

/**
 * Parties: up to six players who queue together. A player is in one party at
 * most. The leader picks the missions and starts the queue. Any member can
 * invite a Steam friend, stop the queue or leave.
 *
 * A party lives in one document. Every change reads it, changes it and
 * writes it back, one change at a time. That holds for one API process, as
 * for the queue.
 *
 * When the members of a party change, its queue is stopped: the slots the
 * queue held were for the old party.
 */
export class Parties extends Context.Service<
	Parties,
	{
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
		/** Removes a member, or takes back the invite to that player. */
		kick(
			player: PartyPlayer,
			steamId: string
		): Effect.Effect<PartyStatus, Failure>;
		leave(player: PartyPlayer): Effect.Effect<PartyStatus, Failure>;
		promote(
			player: PartyPlayer,
			steamId: string
		): Effect.Effect<PartyStatus, Failure>;
		select(
			player: PartyPlayer,
			selection: QueueSelection
		): Effect.Effect<PartyStatus, Failure>;
		startQueue(player: PartyPlayer): Effect.Effect<PartyStatus, Failure>;
		/** The party, the invites and the queue of a player. */
		status(player: PartyPlayer): Effect.Effect<PartyStatus, DatabaseError>;
		stopQueue(player: PartyPlayer): Effect.Effect<PartyStatus, Failure>;
	}
>()("renown/server/Parties") {
	static readonly layer = Layer.effect(
		Parties,
		Effect.gen(function* () {
			const database = yield* Database;
			const queue = yield* Queue;
			const oneAtATime = yield* Semaphore.make(1);
			let indexed = false;
			/** The cleared entries of a player, for one schedule. */
			const clearedOf = new Map<
				string,
				{ at: number; cleared: readonly string[]; schedule: string }
			>();
			/** When each player sent invites and tried codes lately. */
			const invitesBy = new Map<string, number[]>();
			const codesBy = new Map<string, number[]>();

			/** Counts one action. False when the player did too many lately. */
			const allowed = (
				memory: Map<string, number[]>,
				key: string,
				now: number,
				windowMs: number,
				limit: number
			) => {
				const recent = (memory.get(key) ?? []).filter(
					(at) => now - at < windowMs
				);
				if (recent.length >= limit) {
					return false;
				}
				if (memory.size >= MEMORY) {
					memory.clear();
				}
				memory.set(key, [...recent, now]);
				return true;
			};

			const parties = <A>(
				query: (collection: ReturnType<typeof partyCollection>) => Promise<A>
			) => database.run((db) => query(partyCollection(db)));

			const ensureIndexes = Effect.gen(function* () {
				if (indexed) {
					return;
				}
				yield* parties(async (collection) => {
					await collection.createIndex(
						{ expiresAt: 1 },
						{ expireAfterSeconds: 0 }
					);
					await collection.createIndex({ memberIds: 1 });
					await collection.createIndex({ inviteIds: 1 });
					await collection.createIndex({ code: 1 }, { unique: true });
				});
				yield* database.run((db) =>
					db.collection("renown_run_sessions").createIndex({ steamId: 1 })
				);
				indexed = true;
			});

			const save = (party: StoredParty, now: number) => {
				const { _id, ...fields } = party;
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

			/** The key of a party's tickets in the queue: none for one player. */
			const queueParty = (party: StoredParty) =>
				party.members.length > 1 ? party._id : null;

			/** Stops the queue of everyone who was in the party a moment ago. */
			const stopQueueOf = (party: StoredParty) =>
				queue.dequeue(party.memberIds, party._id);

			const asMember = (player: PartyPlayer, now: number): StoredPartyMember => ({
				displayName: player.displayName,
				image: player.image,
				joinedAt: new Date(now),
				seenAt: new Date(now),
				steamId: player.steamId,
				userId: player.userId,
			});

			/**
			 * The party of a player after the members who are gone were
			 * dropped, or null for a player without one. It notes that the
			 * player was here. Call it one at a time.
			 */
			const load = (player: PartyPlayer, now: number) =>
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
										displayName: player.displayName,
										image: player.image,
										seenAt: new Date(now),
									}
								: member
						),
					};
					const party = pruneParty(touched, now, player.steamId);
					if (!party) {
						yield* remove(stored);
						return null;
					}
					if (partyChanged(stored, party)) {
						yield* stopQueueOf(stored);
						yield* save(party, now);
					} else if (stale) {
						yield* save(party, now);
					}
					return party;
				});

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
			const withoutMember = (
				party: StoredParty,
				steamId: string,
				now: number
			) =>
				Effect.gen(function* () {
					yield* stopQueueOf(party);
					const members = party.members.filter(
						(member) => member.steamId !== steamId
					);
					const rest = pruneParty({ ...party, members }, now);
					if (rest) {
						yield* save(rest, now);
					} else {
						yield* remove(party);
					}
				});

			/** Every mission that can be queued now, in display order. */
			const currentEntries = (now: number) =>
				Effect.map(readRenownConfig, (config) =>
					getPlaylistStates(new Date(now), config).flatMap(
						(state) => state.current.entries
					)
				).pipe(Effect.provideService(Database, database));

			/** The entries each of these players has cleared. */
			const clearedFor = (
				steamIds: readonly string[],
				entries: readonly PlaylistEntry[],
				now: number
			) =>
				Effect.gen(function* () {
					const schedule = entries.map((entry) => entry.id).join();
					const result = new Map<string, readonly string[]>();
					for (const steamId of steamIds) {
						const known = clearedOf.get(steamId);
						const age = known ? now - known.at : -1;
						if (
							known &&
							known.schedule === schedule &&
							age >= 0 &&
							age < partyTuning.clearedMs
						) {
							result.set(steamId, known.cleared);
							continue;
						}
						// A read that fails shows the mission as not cleared: it
						// must not take the party screen down.
						const rows = yield* database
							.run((db) =>
								db
									.collection<ClearRow>("renown_run_sessions")
									.find({ steamId })
									.sort({ syncedAt: -1 })
									.limit(2000)
									.toArray()
							)
							.pipe(Effect.orElseSucceed((): ClearRow[] => []));
						const cleared = clearedEntries(rows, entries);
						if (clearedOf.size >= MEMORY) {
							clearedOf.clear();
						}
						clearedOf.set(steamId, { at: now, cleared, schedule });
						result.set(steamId, cleared);
					}
					return result;
				});

			const status = (player: PartyPlayer) =>
				Effect.gen(function* () {
					const now = yield* Clock.currentTimeMillis;
					const party = yield* oneAtATime.withPermits(1)(load(player, now));
					const invited = yield* parties((collection) =>
						collection.find({ inviteIds: player.steamId }).limit(10).toArray()
					);
					const entries = yield* currentEntries(now);
					const cleared = yield* clearedFor(
						party ? party.memberIds : [player.steamId],
						entries,
						now
					);
					const detail = yield* queue.detail(player.steamId);
					return {
						generatedAt: new Date(now).toISOString(),
						invites: invited.flatMap(
							(other) => publicInvite(other, player.steamId, now) ?? []
						),
						lobby: detail.lobby,
						me: {
							cleared: cleared.get(player.steamId) ?? [],
							displayName: player.displayName,
							image: player.image,
							steamId: player.steamId,
						},
						open: player.mayQueue,
						party: party
							? publicParty(party, player.steamId, cleared, now)
							: null,
						queue: detail.queue,
					} satisfies PartyStatus;
				});

			/** Runs one change one at a time, then answers with the new status. */
			const change = (
				player: PartyPlayer,
				run: (now: number) => Effect.Effect<void, Failure>
			) =>
				Effect.gen(function* () {
					const now = yield* Clock.currentTimeMillis;
					yield* oneAtATime.withPermits(1)(run(now));
					return yield* status(player);
				});

			const leaderOnly = (party: StoredParty, player: PartyPlayer) =>
				party.leaderId === player.steamId
					? Effect.void
					: refused(403, "Only the party leader can do that");

			const invite = (player: PartyPlayer, steamId: string) =>
				change(player, (now) =>
					Effect.gen(function* () {
						if (steamId === player.steamId) {
							return yield* refused(400, "You are in your own party already");
						}
						const party = yield* loadOrCreate(player, now);
						if (party.memberIds.includes(steamId)) {
							return;
						}
						if (party.members.length >= PARTY_MAX_MEMBERS) {
							return yield* refused(409, "The party is full");
						}
						if (party.inviteIds.includes(steamId)) {
							return;
						}
						if (party.invites.length >= PARTY_MAX_INVITES) {
							return yield* refused(
								409,
								"Too many invites are out. Wait for an answer or take one back."
							);
						}
						if (
							!allowed(
								invitesBy,
								player.steamId,
								now,
								INVITE_WINDOW_MS,
								partyTuning.invitesPerWindow
							)
						) {
							return yield* refused(429, "Too many invites. Wait a moment.");
						}
						// Only a Steam friend can be invited, so nobody gets
						// invites from strangers.
						const list = yield* Effect.promise(() =>
							readFriendIds(player.steamId, now)
						);
						if (list.problem) {
							return yield* refused(
								409,
								list.problem === "private"
									? "Your Steam friends list is not public. Share the party link instead."
									: "Steam friends are not available right now. Share the party link instead."
							);
						}
						if (!list.ids.includes(steamId)) {
							return yield* refused(403, "You can invite your Steam friends only");
						}
						const account = yield* database.run((db) =>
							db
								.collection("account")
								.findOne({ accountId: steamId, providerId: "steam" })
						);
						if (!account) {
							return yield* refused(
								404,
								"That friend has no Renown account yet. Send them the party link."
							);
						}
						const summary = (yield* Effect.promise(() =>
							readSummaries([steamId], now)
						)).get(steamId);
						yield* save(
							{
								...party,
								inviteIds: [...party.inviteIds, steamId],
								invites: [
									...party.invites,
									{
										displayName:
											summary?.displayName ?? `Steam ${steamId.slice(-6)}`,
										image: summary?.image ?? null,
										invitedBy: player.steamId,
										sentAt: new Date(now),
										steamId,
									},
								],
							},
							now
						);
					})
				);

			const join = (player: PartyPlayer, target: PartyJoin) =>
				change(player, (now) =>
					Effect.gen(function* () {
						const byCode = "code" in target;
						if (
							byCode &&
							!allowed(
								codesBy,
								player.steamId,
								now,
								CODE_WINDOW_MS,
								partyTuning.codesPerMinute
							)
						) {
							return yield* refused(429, "Too many tries. Wait a moment.");
						}
						const stored = yield* parties((collection) =>
							collection.findOne(
								byCode
									? { code: target.code }
									: { _id: target.partyId, inviteIds: player.steamId }
							)
						);
						const party = stored ? pruneParty(stored, now) : null;
						if (!(stored && party)) {
							return yield* refused(
								404,
								byCode
									? "No party has this code"
									: "That invite is no longer open"
							);
						}
						if (party.memberIds.includes(player.steamId)) {
							return;
						}
						if (!(byCode || publicInvite(party, player.steamId, now))) {
							return yield* refused(404, "That invite is no longer open");
						}
						if (party.members.length >= PARTY_MAX_MEMBERS) {
							return yield* refused(409, "That party is full");
						}
						// A player is in one party: joining one leaves the other.
						const current = yield* load(player, now);
						if (current) {
							yield* withoutMember(current, player.steamId, now);
						}
						yield* queue.dequeue([player.steamId], null);
						yield* stopQueueOf(stored);
						const invites = party.invites.filter(
							(entry) => entry.steamId !== player.steamId
						);
						yield* save(
							{
								...party,
								inviteIds: invites.map((entry) => entry.steamId),
								invites,
								memberIds: [...party.memberIds, player.steamId],
								members: [...party.members, asMember(player, now)],
							},
							now
						);
					})
				);

			const decline = (player: PartyPlayer, partyId: string) =>
				change(player, (now) =>
					Effect.gen(function* () {
						const party = yield* parties((collection) =>
							collection.findOne({ _id: partyId, inviteIds: player.steamId })
						);
						if (!party) {
							return;
						}
						const invites = party.invites.filter(
							(entry) => entry.steamId !== player.steamId
						);
						yield* save(
							{
								...party,
								inviteIds: invites.map((entry) => entry.steamId),
								invites,
							},
							now
						);
					})
				);

			const leave = (player: PartyPlayer) =>
				change(player, (now) =>
					Effect.gen(function* () {
						const party = yield* load(player, now);
						if (party) {
							yield* withoutMember(party, player.steamId, now);
						}
						yield* queue.dequeue([player.steamId], null);
					})
				);

			const kick = (player: PartyPlayer, steamId: string) =>
				change(player, (now) =>
					Effect.gen(function* () {
						const party = yield* load(player, now);
						if (!party) {
							return yield* refused(404, "You are not in a party");
						}
						if (steamId === player.steamId) {
							return yield* refused(400, "Leave the party instead");
						}
						if (party.memberIds.includes(steamId)) {
							yield* leaderOnly(party, player);
							yield* withoutMember(party, steamId, now);
							return;
						}
						// Taking back an invite: the leader, or whoever sent it.
						const pending = party.invites.find(
							(entry) => entry.steamId === steamId
						);
						if (!pending) {
							return;
						}
						if (pending.invitedBy !== player.steamId) {
							yield* leaderOnly(party, player);
						}
						const invites = party.invites.filter(
							(entry) => entry.steamId !== steamId
						);
						yield* save(
							{
								...party,
								inviteIds: invites.map((entry) => entry.steamId),
								invites,
							},
							now
						);
					})
				);

			const promote = (player: PartyPlayer, steamId: string) =>
				change(player, (now) =>
					Effect.gen(function* () {
						const party = yield* load(player, now);
						if (!party) {
							return yield* refused(404, "You are not in a party");
						}
						yield* leaderOnly(party, player);
						if (!party.memberIds.includes(steamId)) {
							return yield* refused(404, "That player is not in the party");
						}
						yield* save({ ...party, leaderId: steamId }, now);
					})
				);

			const select = (player: PartyPlayer, selection: QueueSelection) =>
				change(player, (now) =>
					Effect.gen(function* () {
						const party = yield* loadOrCreate(player, now);
						yield* leaderOnly(party, player);
						// A search for the old missions stops: the leader starts
						// the queue again for the new ones.
						yield* stopQueueOf(party);
						yield* save(
							{
								...party,
								selection: {
									entryIds: [...new Set(selection.entryIds)],
									pick: selection.pick,
								},
							},
							now
						);
					})
				);

			const startQueue = (player: PartyPlayer) =>
				change(player, (now) =>
					Effect.gen(function* () {
						if (!player.mayQueue) {
							return yield* refused(403, "Renown is not open yet");
						}
						const party = yield* loadOrCreate(player, now);
						yield* leaderOnly(party, player);
						// Everyone has to be here: a slot is held for each member.
						const away = party.members.find(
							(member) => now - member.seenAt.getTime() >= MEMBER_AWAY_MS
						);
						if (away) {
							return yield* refused(
								409,
								`${away.displayName} is away. Wait for them or remove them from the party.`
							);
						}
						const entries = yield* currentEntries(now);
						const cleared = yield* clearedFor(party.memberIds, entries, now);
						const wanted = resolveSelection(
							party.selection,
							entries.map((entry) => entry.id),
							party.memberIds.map((id) => cleared.get(id) ?? [])
						);
						// The leader stands first, so the starts of servers count
						// against the player who asked.
						const members = [...party.members].sort(
							(a, b) =>
								Number(b.steamId === party.leaderId) -
								Number(a.steamId === party.leaderId)
						);
						yield* queue.enqueue(player.steamId, members, {
							entryIds: wanted.entryIds,
							partyId: queueParty(party),
							playlistIds: wanted.playlistIds,
						});
					})
				);

			const stopQueue = (player: PartyPlayer) =>
				change(player, (now) =>
					Effect.gen(function* () {
						const party = yield* load(player, now);
						yield* queue.dequeue(
							party ? party.memberIds : [player.steamId],
							party?._id ?? null
						);
					})
				);

			const friends = (player: PartyPlayer) =>
				Effect.gen(function* () {
					const now = yield* Clock.currentTimeMillis;
					const list = yield* Effect.promise(() =>
						readFriendIds(player.steamId, now)
					);
					if (list.problem) {
						return { friends: [], more: 0, problem: list.problem };
					}
					const accounts = yield* database.run((db) =>
						db
							.collection<{ accountId?: unknown }>("account")
							.find({ accountId: { $in: [...list.ids] }, providerId: "steam" })
							.limit(5000)
							.toArray()
					);
					const onRenown = new Set(
						accounts.flatMap((account) =>
							typeof account.accountId === "string" ? [account.accountId] : []
						)
					);
					// Friends who can be invited come first: Steam names only
					// 100 accounts per call.
					const shown = [
						...list.ids.filter((id) => onRenown.has(id)),
						...list.ids.filter((id) => !onRenown.has(id)),
					].slice(0, LISTED_FRIENDS);
					const summaries = yield* Effect.promise(() =>
						readSummaries(shown, now)
					);
					const party = yield* parties((collection) =>
						collection.findOne({ memberIds: player.steamId })
					);
					const listed: SteamFriend[] = shown.flatMap((id) => {
						const summary = summaries.get(id);
						return summary
							? [
									{
										...summary,
										inParty: party?.memberIds.includes(id) ?? false,
										invited: party?.inviteIds.includes(id) ?? false,
										onRenown: onRenown.has(id),
									},
								]
							: [];
					});
					if (listed.length === 0 && shown.length > 0) {
						return { friends: [], more: 0, problem: "unavailable" as const };
					}
					listed.sort(
						(a, b) =>
							FRIEND_STATUS_ORDER.indexOf(a.status) -
								FRIEND_STATUS_ORDER.indexOf(b.status) ||
							Number(b.onRenown) - Number(a.onRenown) ||
							a.displayName.localeCompare(b.displayName)
					);
					return {
						friends: listed,
						more: list.ids.length - listed.length,
						problem: null,
					};
				});

			return Parties.of({
				create: (player) =>
					change(player, (now) => Effect.asVoid(loadOrCreate(player, now))),
				decline,
				friends,
				invite,
				join,
				kick,
				leave,
				promote,
				select,
				startQueue,
				status,
				stopQueue,
			});
		})
	);
}

type Db = Parameters<Parameters<Database["Service"]["run"]>[0]>[0];

function partyCollection(db: Db) {
	return db.collection<StoredParty>(PARTIES);
}
