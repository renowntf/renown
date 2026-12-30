import {
	DEFAULT_MATCHMAKING_SETTINGS,
	partyFullRefusal,
} from "@renown/game-data";
import { Clock, Effect } from "effect";

import {
	closePartyInvite,
	notifyPartyInvite,
	notifyPartyJoined,
} from "../notification-producers";
import { keepPlaying } from "../party-presence";
import { friendJoin, withoutRequest, withRequest } from "../party-requests";
import {
	INVITE_TTL_MS,
	openRequests,
	pruneParty,
	publicInvite,
	type StoredParty,
	type StoredPartyRequest,
} from "../party-rules";
import {
	type FriendIds,
	type FriendSummary,
	readFriendIds,
	readSummaries,
} from "../steam-friends";
import {
	CODE_WINDOW_MS,
	INVITE_WINDOW_MS,
	type PartyJoin,
	type PartyPlayer,
	partyTuning,
	refused,
} from "./party-model";
import type { PartyKit } from "./party-reads";
import { asMember, leaderOnly } from "./party-store";

/**
 * How players come into a party: invites to Steam friends, invite codes,
 * joins from the friends list and the requests a leader answers.
 */
export function makePartyJoins(kit: PartyKit) {
	const { change, database, gates, parties, queue, save, tell } = kit;

	/** A party read a moment ago without the members who are gone. */
	const standing = (stored: StoredParty | null, now: number) =>
		stored
			? Effect.map(
					database.run((db) => keepPlaying(db, stored, now)),
					(party) => pruneParty(party, now)
				)
			: Effect.succeed(null);

	/** Counts one invite or join request of the player; false when too many. */
	const mayInvite = (player: PartyPlayer, now: number) =>
		gates.invites.allow(
			player.steamId,
			now,
			INVITE_WINDOW_MS,
			partyTuning.invitesPerWindow
		);

	/**
	 * The player's Steam friends. Asked before the change that needs them, never
	 * inside it: the changes and reads of every party take turns, and Steam may
	 * take seconds to answer.
	 */
	const steamFriends = (player: PartyPlayer) =>
		Effect.flatMap(Clock.currentTimeMillis, (now) =>
			Effect.promise(() => readFriendIds(player.steamId, now))
		);

	/** The invite itself, with what Steam said about the friend. */
	const sendInvite = (
		player: PartyPlayer,
		steamId: string,
		list: FriendIds,
		summary: FriendSummary | undefined
	) =>
		change(player, (now) =>
			Effect.gen(function* () {
				if (steamId === player.steamId) {
					return yield* refused(400, "You are in your own party already");
				}
				const party = yield* kit.loadOrCreate(player, now);
				if (party.memberIds.includes(steamId)) {
					return;
				}
				const caps = yield* kit.partyCaps;
				// The party holds the team of what it queues for (party-size.ts).
				const capacity = yield* kit.capacityOf(party.selection, now);
				if (party.members.length >= capacity.seats) {
					return yield* refused(409, partyFullRefusal(capacity, "The"));
				}
				if (party.inviteIds.includes(steamId)) {
					return;
				}
				if (party.invites.length >= caps.maxInvites) {
					return yield* refused(
						409,
						"Too many invites are out. Wait for an answer or take one back."
					);
				}
				if (!mayInvite(player, now)) {
					return yield* refused(429, "Too many invites. Wait a moment.");
				}
				// Only a Steam friend can be invited, so nobody gets invites
				// from strangers.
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
				// A player who ignores invites never hears of this one.
				if ((yield* kit.settingsFor([steamId])).get(steamId)?.ignoreInvites) {
					return;
				}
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
				yield* tell((db) =>
					notifyPartyInvite(
						db,
						{
							expiresAt: new Date(now + INVITE_TTL_MS),
							from: player.displayName,
							partyId: party._id,
							sentAt: new Date(now),
							steamId,
						},
						new Date(now)
					)
				);
			})
		);

	const invite = (player: PartyPlayer, steamId: string) =>
		Effect.gen(function* () {
			const list = yield* steamFriends(player);
			const now = yield* Clock.currentTimeMillis;
			// Steam is asked about friends only, not about any id sent here.
			const isFriend = !list.problem && list.ids.includes(steamId);
			const summaries = yield* Effect.promise(() =>
				readSummaries(isFriend ? [steamId] : [], now)
			);
			return yield* sendInvite(player, steamId, list, summaries.get(steamId));
		});

	/**
	 * Brings a player into a party. A player is in one party: they leave the
	 * one they were in and their queue. Only the leader stops the party's
	 * queue for everyone (#142): a merc who comes in by an invite, the link or
	 * the friends list waits while the party is in the queue. A join request
	 * the leader accepts (`byLeader`) stops it, as its slots were for the old
	 * team.
	 */
	const admit = (
		stored: StoredParty,
		party: StoredParty,
		player: PartyPlayer,
		now: number,
		byLeader = false
	) =>
		Effect.gen(function* () {
			if (!byLeader && (yield* queue.queued(stored.memberIds)).size > 0) {
				return yield* refused(
					409,
					"This party is in the queue right now. You can join once the leader stops the search or the match is over."
				);
			}
			// No more than the team of what the party queues for, so nobody
			// joins a party that then cannot play its mission.
			const capacity = yield* kit.capacityOf(party.selection, now);
			if (party.members.length >= capacity.seats) {
				return yield* refused(409, partyFullRefusal(capacity, "That"));
			}
			const current = yield* kit.load(player, now);
			if (current) {
				yield* kit.withoutMember(current, player.steamId, now);
			}
			yield* queue.dequeue([player.steamId], null, player.steamId);
			yield* kit.stopQueueOf(stored);
			yield* save(
				{
					...kit.withoutInvite(
						withoutRequest(party, player.steamId, now),
						player.steamId
					),
					memberIds: [...party.memberIds, player.steamId],
					members: [...party.members, asMember(player, now)],
				},
				now
			);
			yield* tell(async (db) => {
				await closePartyInvite(db, player.steamId, party._id, new Date(now));
				await notifyPartyJoined(
					db,
					{ memberIds: party.memberIds, partyId: party._id },
					player,
					new Date(now)
				);
			});
		});

	/**
	 * A join from the friends list. The leader's invite mode decides
	 * (party-requests.ts); an invite already sent always lets them in. `list`
	 * is what Steam said before the change.
	 */
	const joinFriend = (
		player: PartyPlayer,
		friendId: string,
		list: FriendIds,
		now: number
	) =>
		Effect.gen(function* () {
			if (list.problem || !list.ids.includes(friendId)) {
				return yield* refused(
					403,
					"You can join a Steam friend's party only. Ask them for the invite link."
				);
			}
			const stored = yield* parties((collection) =>
				collection.findOne({ memberIds: friendId })
			);
			const party = yield* standing(stored, now);
			if (!(stored && party)) {
				return yield* refused(404, "Your friend is not in a party");
			}
			if (party.memberIds.includes(player.steamId)) {
				return;
			}
			const mode =
				(yield* kit.settingsFor([party.leaderId])).get(party.leaderId)
					?.inviteMode ?? DEFAULT_MATCHMAKING_SETTINGS.inviteMode;
			const verdict = friendJoin(
				mode,
				publicInvite(party, player.steamId, now) !== undefined
			);
			if (verdict.kind === "refuse") {
				return yield* refused(403, verdict.message);
			}
			if (verdict.kind === "join") {
				return yield* admit(stored, party, player, now);
			}
			const open = openRequests(party, now);
			if (open.some((request) => request.steamId === player.steamId)) {
				return;
			}
			if (open.length >= (yield* kit.partyCaps).maxInvites) {
				return yield* refused(
					409,
					"That party has too many requests waiting. Try again later."
				);
			}
			if (!mayInvite(player, now)) {
				return yield* refused(429, "Too many requests. Wait a moment.");
			}
			// Only the requests change: the members are as they were.
			const { requests } = withRequest(
				party,
				{
					displayName: player.displayName,
					image: player.image,
					steamId: player.steamId,
					userId: player.userId,
				},
				now
			);
			yield* parties((collection) =>
				collection.updateOne({ _id: stored._id }, { $set: { requests } })
			);
			kit.news.note(party.memberIds);
		});

	/** A join with the party's code, or with an invite. */
	const joinOpen = (
		player: PartyPlayer,
		target: Exclude<PartyJoin, { friend: string }>
	) =>
		change(player, (now) =>
			Effect.gen(function* () {
				const byCode = "code" in target;
				if (
					byCode &&
					!gates.codes.allow(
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
				const party = yield* standing(stored, now);
				if (!(stored && party)) {
					return yield* refused(
						404,
						byCode ? "No party has this code" : "That invite is no longer open"
					);
				}
				if (party.memberIds.includes(player.steamId)) {
					return;
				}
				if (!(byCode || publicInvite(party, player.steamId, now))) {
					return yield* refused(404, "That invite is no longer open");
				}
				yield* admit(stored, party, player, now);
			})
		);

	const join = (player: PartyPlayer, target: PartyJoin) => {
		if ("friend" in target) {
			const { friend } = target;
			return Effect.flatMap(steamFriends(player), (list) =>
				change(player, (now) => joinFriend(player, friend, list, now))
			);
		}
		return joinOpen(player, target);
	};

	/**
	 * Refuses to let a friend in who moved on since they asked: a request stays
	 * open for ten minutes, and it must not cost them a match that was found or
	 * the squad they are in by now.
	 */
	const stillFree = (request: StoredPartyRequest, now: number) =>
		Effect.gen(function* () {
			const { displayName, sentAt, steamId } = request;
			const other = yield* standing(
				yield* parties((collection) =>
					collection.findOne({ memberIds: steamId })
				),
				now
			);
			const since = (member: { joinedAt: Date }) =>
				member.joinedAt.getTime() > sentAt.getTime();
			const own = other?.members.find((member) => member.steamId === steamId);
			const mates =
				other?.members.filter((member) => member.steamId !== steamId) ?? [];
			if (own && mates.length > 0 && (since(own) || mates.every(since))) {
				return yield* refused(409, `${displayName} is in another party now.`);
			}
			if ((yield* queue.detail(steamId)).queue?.match) {
				return yield* refused(
					409,
					`${displayName} has a match right now. Let them in when it is over.`
				);
			}
		});

	/** The leader lets a friend who asked to join in (`accept`), or not. */
	const answerRequest = (
		player: PartyPlayer,
		steamId: string,
		accept: boolean
	) =>
		change(player, (now) =>
			Effect.gen(function* () {
				const party = yield* kit.loadOwn(player, now);
				yield* leaderOnly(party, player);
				const request = openRequests(party, now).find(
					(entry) => entry.steamId === steamId
				);
				if (!request) {
					return yield* refused(404, "That request is no longer open");
				}
				if (!accept) {
					yield* save(withoutRequest(party, steamId, now), now);
					kit.news.note([steamId]);
					return;
				}
				yield* stillFree(request, now);
				// The friend asked to come: they join as they asked.
				yield* admit(party, party, { ...request, mayQueue: false }, now, true);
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
				yield* save(kit.withoutInvite(party, player.steamId), now);
				yield* tell((db) =>
					closePartyInvite(db, player.steamId, partyId, new Date(now))
				);
			})
		);

	return { answerRequest, decline, invite, join };
}
