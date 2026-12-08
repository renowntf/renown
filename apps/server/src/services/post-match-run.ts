import type { PlaylistId } from "@renown/game-data";
import {
	effectiveTunables,
	getPlaylistStates,
	teamSize,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import type { ApiError, DatabaseError } from "../errors";
import { readSettings } from "../matchmaking-settings-store";
import { closeGroup, planGroup } from "../post-match-lobby";
import {
	postMatchTuning,
	type StoredGroup,
	type StoredPostMatch,
	type StoredRequeue,
} from "../post-match-model";
import {
	fallsBack,
	settleCountdown,
	startCountdown,
	stopCountdown,
} from "../post-match-rules";
import {
	type ActingPlayer,
	actingPlayer,
	onGameServers,
	partyOf,
	postMatchGroups,
	postMatchPlayers,
	stayingOn,
	ticketsOf,
	withMatch,
} from "../post-match-store";
import { readRenownConfig } from "../store";
import { Database } from "./database";
import type { Parties } from "./party";
import type { PartyPlayer } from "./party-model";
import type { Queue } from "./queue";

// What post-match does on its own, without a request of the merc: queue when
// a countdown runs out, close a lobby group and queue its ready mercs, start
// the countdown again for those who fall back, and keep the tickets it made
// alive for mercs still in TF2 or with the site in a background tab.

/** The services post-match acts through, and its memory of open sites. */
export interface PostMatchKit {
	database: Database["Service"];
	parties: Parties["Service"];
	queue: Queue["Service"];
	/** When each merc's site last asked about post-match. */
	sites: Map<string, number>;
}

/** Above this many remembered sites, the old ones are dropped. */
const SITES_MEMORY = 5000;

/** Notes that a merc's site asked about post-match now. */
export function noteSite(kit: PostMatchKit, steamId: string, now: number) {
	if (kit.sites.size >= SITES_MEMORY) {
		kit.sites.clear();
	}
	kit.sites.set(steamId, now);
}

const db = <A>(kit: PostMatchKit, run: (db: Db) => Promise<A>) =>
	kit.database.run(run);

/** Saves a merc's record whole. */
export const saveRecord = (kit: PostMatchKit, record: StoredPostMatch) =>
	db(kit, (database) =>
		postMatchPlayers(database).updateOne(
			{ _id: record._id },
			{ $set: record },
			{ upsert: true }
		)
	);

/** Saves a group whole. */
export const saveGroup = (kit: PostMatchKit, group: StoredGroup) =>
	db(kit, (database) =>
		postMatchGroups(database).updateOne(
			{ _id: group._id },
			{ $set: group },
			{ upsert: true }
		)
	);

/** The mercs of these still on this server with the crew (stayingOn). */
export const stayingWith = (
	kit: PostMatchKit,
	serverId: string,
	steamIds: readonly string[],
	now: number
) =>
	db(kit, (database) =>
		stayingOn(database, serverId, steamIds, now, postMatchTuning.gamePresenceMs)
	);

/** The playlists of today, for drop-in and the team size. */
export const playlistStates = (kit: PostMatchKit, now: number) =>
	Effect.map(readRenownConfig, (config) => ({
		maxMembers: effectiveTunables(config).party.maxMembers,
		states: getPlaylistStates(new Date(now), config),
	})).pipe(Effect.provideService(Database, kit.database));

/**
 * The mercs of these who are here for the queue: their site asked lately (a
 * background tab too) or a game server still has them.
 */
export const presentOf = (
	kit: PostMatchKit,
	steamIds: readonly string[],
	now: number
) =>
	Effect.gen(function* () {
		const onServers = yield* db(kit, (database) =>
			onGameServers(database, steamIds, now - postMatchTuning.gamePresenceMs)
		);
		for (const steamId of steamIds) {
			const seen = kit.sites.get(steamId);
			if (seen !== undefined && now - seen < postMatchTuning.sitePresenceMs) {
				onServers.add(steamId);
			}
		}
		return onServers;
	});

function asPartyPlayer(player: ActingPlayer): PartyPlayer {
	return {
		displayName: player.displayName,
		image: player.image,
		mayQueue: player.mayQueue,
		steamId: player.steamId,
		userId: player.userId,
	};
}

/** The queue's refusal as one line, or null when it took the request. */
export const refusalOf = (
	effect: Effect.Effect<unknown, ApiError | DatabaseError>
): Effect.Effect<string | null, DatabaseError> =>
	effect.pipe(
		Effect.as<string | null>(null),
		Effect.catchTag("ApiError", (error) =>
			Effect.succeed<string | null>(error.message)
		)
	);

/**
 * Queues a merc (or their party, as its leader) for a playlist through the
 * party queue. Answers the refusal, or null.
 */
export const queueFor = (
	kit: PostMatchKit,
	player: ActingPlayer | null,
	playlistId: PlaylistId,
	now: number
) =>
	Effect.gen(function* () {
		if (!player) {
			return "No Renown account is linked to this Steam account";
		}
		if (!player.allowed) {
			return "This account cannot queue";
		}
		const party = yield* db(kit, (database) =>
			partyOf(database, player.steamId, now)
		);
		const present = yield* presentOf(
			kit,
			party ? party.party.memberIds : [player.steamId],
			now
		);
		return yield* refusalOf(
			kit.parties.requeue(asPartyPlayer(player), playlistId, present)
		);
	});

/** A countdown that ran out: the API queues its owner now. */
export const runCountdown = (
	kit: PostMatchKit,
	record: StoredPostMatch,
	now: number
) =>
	Effect.gen(function* () {
		const requeue = record.requeue;
		if (!requeue || requeue.state !== "pending") {
			return;
		}
		const owner = record._id;
		const party = yield* db(kit, (database) => partyOf(database, owner, now));
		const stays = (yield* stayingWith(kit, record.serverId, [owner], now)).has(
			owner
		);
		let next: StoredRequeue;
		if (party && party.leaderId !== owner) {
			next = stopCountdown(
				requeue,
				now,
				`${party.leaderName} leads your party now and queues it`
			);
		} else if (stays) {
			// Crew hold first: the server keeps the crew together for the next
			// run. Leaving it starts the countdown again (restartLeavers).
			next = {
				...stopCountdown(requeue, now, "Stayed on the server with the crew"),
				heldByCrew: true,
			};
		} else if (
			(yield* db(kit, (database) => ticketsOf(database, [owner], now))).has(
				owner
			)
		) {
			next = settleCountdown(requeue, now, null);
		} else {
			const player = yield* db(kit, (database) =>
				actingPlayer(database, owner, now)
			);
			next = settleCountdown(
				requeue,
				now,
				yield* queueFor(kit, player, requeue.playlistId, now)
			);
		}
		yield* saveRecord(kit, {
			...record,
			requeue: next,
			updatedAt: new Date(now),
		});
	});

/**
 * Starts the auto-queue again for mercs who left a lobby group or did not
 * ready (post-match-rules.ts fallsBack). In a party only the leader's
 * record counts: the countdown is the party's.
 */
export const fallBack = (
	kit: PostMatchKit,
	steamIds: readonly string[],
	now: number
) =>
	Effect.gen(function* () {
		const tickets = yield* db(kit, (database) =>
			ticketsOf(database, steamIds, now)
		);
		for (const steamId of steamIds) {
			const record = yield* db(kit, (database) =>
				postMatchPlayers(database).findOne({ _id: steamId })
			);
			if (!record) {
				continue;
			}
			const party = yield* db(kit, (database) =>
				partyOf(database, steamId, now)
			);
			if (party && party.leaderId !== steamId) {
				continue;
			}
			const settings = yield* db(kit, (database) =>
				readSettings(database, steamId)
			);
			if (
				!fallsBack(record.requeue, settings.autoQueue, tickets.has(steamId))
			) {
				continue;
			}
			yield* saveRecord(kit, {
				...record,
				requeue: startCountdown(
					now,
					record.playlistId,
					party?.partyId ?? null,
					"fallback"
				),
				updatedAt: new Date(now),
			});
		}
	});

/** Notes on a ready merc's record that the lobby queued them (or why not). */
const noteLobbyQueue = (
	kit: PostMatchKit,
	steamId: string,
	playlistId: PlaylistId,
	failure: string | null,
	now: number
) =>
	Effect.gen(function* () {
		const record = yield* db(kit, (database) =>
			postMatchPlayers(database).findOne({ _id: steamId })
		);
		if (!record) {
			return;
		}
		const requeue = settleCountdown(
			{
				...startCountdown(now, playlistId, null, "lobby"),
				dueAt: new Date(now),
			},
			now,
			failure
		);
		yield* saveRecord(kit, { ...record, requeue, updatedAt: new Date(now) });
	});

/**
 * Closes a lobby group: its ready mercs form one party (or go alone) and
 * are queued for the run's playlist; the others fall back to their own
 * auto-queue. A refusal of the queue is kept on the group's outcome.
 */
export const formGroup = (kit: PostMatchKit, group: StoredGroup, now: number) =>
	Effect.gen(function* () {
		const tickets = yield* db(kit, (database) =>
			ticketsOf(database, group.memberIds, now)
		);
		const { maxMembers, states } = yield* playlistStates(kit, now);
		const state = states.find(
			(entry) => entry.playlist.id === group.playlistId
		);
		const seats = state
			? Math.min(
					maxMembers,
					teamSize({
						dropIn: state.playlist.dropIn,
						maxPlayers: state.playlist.maxPlayers,
						modifiers: state.current.modifiers,
					})
				)
			: maxMembers;
		const plan = planGroup(
			group,
			withMatch(tickets, now),
			seats,
			yield* stayingWith(kit, group.serverId, group.memberIds, now)
		);
		const { outcome } = plan;
		const playerOf = (steamId: string) =>
			db(kit, (database) => actingPlayer(database, steamId, now));
		if (outcome.party.length > 0 && outcome.partyLeader) {
			const players: ActingPlayer[] = [];
			for (const steamId of outcome.party) {
				const player = yield* playerOf(steamId);
				if (player?.allowed) {
					players.push(player);
				}
			}
			const [leader, ...members] = players;
			let failure: string | null = "Nobody of the party can queue";
			if (leader) {
				failure =
					(yield* refusalOf(
						kit.parties.assemble(
							asPartyPlayer(leader),
							members.map(asPartyPlayer)
						)
					)) ?? (yield* queueFor(kit, leader, group.playlistId, now));
			}
			if (failure) {
				outcome.failures[outcome.partyLeader] = failure;
			}
			yield* noteLobbyQueue(
				kit,
				outcome.partyLeader,
				group.playlistId,
				failure,
				now
			);
		}
		for (const steamId of outcome.solo) {
			const player = yield* playerOf(steamId);
			let failure: string | null = null;
			// Alone means out of a party they were in: only a leader queues one.
			if (player?.allowed) {
				failure = yield* refusalOf(
					kit.parties.assemble(asPartyPlayer(player), [])
				);
			}
			failure ??= yield* queueFor(kit, player, group.playlistId, now);
			if (failure) {
				outcome.failures[steamId] = failure;
			}
			yield* noteLobbyQueue(kit, steamId, group.playlistId, failure, now);
		}
		yield* saveGroup(kit, closeGroup(group, outcome, now));
		yield* fallBack(kit, plan.fallback, now);
	});

/**
 * Mercs whose countdown was held because they stayed on the run's server:
 * once they left it (gone from its reports, or its crew hold names them),
 * while the crew hold lasts, their countdown starts again, if the setting
 * is still on and they hold no ticket.
 */
export const restartLeavers = (kit: PostMatchKit, now: number) =>
	Effect.gen(function* () {
		const held = yield* db(kit, (database) =>
			postMatchPlayers(database)
				.find({
					"requeue.heldByCrew": true,
					"requeue.settledAt": {
						$gte: new Date(now - postMatchTuning.crewHoldMs),
					},
					"requeue.state": "cancelled",
				})
				.limit(200)
				.toArray()
		);
		for (const record of held) {
			const owner = record._id;
			if ((yield* stayingWith(kit, record.serverId, [owner], now)).has(owner)) {
				continue;
			}
			const settings = yield* db(kit, (database) =>
				readSettings(database, owner)
			);
			const tickets = yield* db(kit, (database) =>
				ticketsOf(database, [owner], now)
			);
			const party = yield* db(kit, (database) => partyOf(database, owner, now));
			if (
				!settings.autoQueue ||
				tickets.has(owner) ||
				(party && party.leaderId !== owner)
			) {
				continue;
			}
			yield* saveRecord(kit, {
				...record,
				requeue: startCountdown(
					now,
					record.playlistId,
					party?.partyId ?? null,
					"fallback"
				),
				updatedAt: new Date(now),
			});
		}
	});

/**
 * Keeps the tickets post-match made alive while their mercs are still in
 * TF2 or have the site open in a background tab: the API looks at each such
 * ticket for its merc every few seconds, as an open site does, which also
 * runs matchmaking for it. Only for a while after it queued them.
 */
export const keepAlive = (kit: PostMatchKit, now: number) =>
	Effect.gen(function* () {
		const records = yield* db(kit, (database) =>
			postMatchPlayers(database)
				.find({
					"requeue.settledAt": {
						$gte: new Date(now - postMatchTuning.keepAliveMs),
					},
					"requeue.state": "queued",
				})
				.limit(200)
				.toArray()
		);
		for (const record of records) {
			const party = yield* db(kit, (database) =>
				partyOf(database, record._id, now)
			);
			const ids =
				party && party.leaderId === record._id
					? party.party.memberIds
					: [record._id];
			const tickets = yield* db(kit, (database) =>
				ticketsOf(database, ids, now)
			);
			const present = yield* presentOf(kit, ids, now);
			for (const ticket of tickets.values()) {
				const stale =
					now - ticket.seenAt.getTime() >= postMatchTuning.keepAliveEveryMs;
				if (stale && !ticket.match && present.has(ticket._id)) {
					yield* kit.queue.detail(ticket._id);
				}
			}
		}
	});
