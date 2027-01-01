import { Effect } from "effect";
import type { Db } from "mongodb";

import { readSquadRows, squadSteamIds } from "../match-squad";
import { readSettings } from "../matchmaking-settings-store";
import { joinGroup } from "../post-match-lobby";
import { groupKey, postMatchTuning } from "../post-match-model";
import {
	postMatchState,
	startCountdown,
	stopCountdown,
} from "../post-match-rules";
import {
	actingPlayer,
	partyOf,
	postMatchGroups,
	postMatchPlayers,
	runPlaylist,
	ticketsOf,
} from "../post-match-store";
import { PERSONAL_RUN_ID } from "../run-together";
import {
	type PostMatchKit,
	playlistStates,
	saveGroup,
	saveRecord,
	stayingWith,
} from "./post-match-run";

// How post-match starts for a merc (their run ended, or they turned the
// setting on or off) and what they read. services/post-match.ts runs these
// one at a time.

/** A game server's word that a merc's run ended (POST /api/renown/motd-ticket). */
export interface RunEnd {
	runId: string;
	serverId: string;
	steamId: string;
}

const db = <A>(kit: PostMatchKit, run: (db: Db) => Promise<A>) =>
	kit.database.run(run);

export const recordOf = (kit: PostMatchKit, steamId: string) =>
	db(kit, (database) => postMatchPlayers(database).findOne({ _id: steamId }));

const groupById = (kit: PostMatchKit, groupId: string | null) =>
	groupId
		? db(kit, (database) => postMatchGroups(database).findOne({ _id: groupId }))
		: Effect.succeed(null);

/** The rows of the squad a merc played this run with. */
const squadRows = (kit: PostMatchKit, { runId, serverId, steamId }: RunEnd) =>
	db(kit, (database) => readSquadRows(database, runId, serverId, steamId));

/**
 * The lobby group of this run. Where every merc has a run of their own, it is
 * the open group of whoever of the squad ended first.
 */
const runGroup = (kit: PostMatchKit, end: RunEnd, now: number) =>
	Effect.gen(function* () {
		const { runId, serverId } = end;
		if (!PERSONAL_RUN_ID.test(runId)) {
			return yield* groupById(kit, groupKey(serverId, runId));
		}
		const own = groupKey(serverId, runId);
		const keys = new Set([own]);
		for (const row of yield* squadRows(kit, end)) {
			if (typeof row.runId === "string") {
				keys.add(groupKey(serverId, row.runId));
			}
		}
		const groups = yield* db(kit, (database) =>
			postMatchGroups(database)
				.find({ _id: { $in: [...keys] } })
				.limit(keys.size)
				.toArray()
		);
		return (
			groups.find(
				(group) => group.state === "open" && group.endsAt.getTime() > now
			) ??
			groups.find((group) => group._id === own) ??
			null
		);
	});

/** The merc's record and the lobby group of their last run. */
export const groupOf = (kit: PostMatchKit, steamId: string) =>
	Effect.gen(function* () {
		const own = yield* recordOf(kit, steamId);
		return { group: yield* groupById(kit, own?.groupId ?? null), own };
	});

/**
 * A merc's run ended: their record, a place in the run's lobby group (not
 * for a drop-in playlist) and, with auto-queue on, the countdown. In a party
 * only the leader's setting counts. The same run twice changes nothing.
 */
export const startRun = (kit: PostMatchKit, end: RunEnd, now: number) =>
	Effect.gen(function* () {
		const { runId, serverId, steamId } = end;
		if (!/^[0-9]{17}$/.test(steamId)) {
			return;
		}
		const before = yield* recordOf(kit, steamId);
		if (before?.runId === runId && before.serverId === serverId) {
			return;
		}
		// A merc without a Renown account has no site and no setting.
		const player = yield* db(kit, (database) =>
			actingPlayer(database, steamId, now)
		);
		if (!player) {
			return;
		}
		const playlistId = yield* db(kit, (database) =>
			runPlaylist(database, serverId, runId, steamId)
		);
		const { states } = yield* playlistStates(kit, now);
		const dropIn =
			states.find((state) => state.playlist.id === playlistId)?.playlist
				.dropIn === true;
		const party = yield* db(kit, (database) => partyOf(database, steamId, now));
		// An Expedition is drop-in: no lobby to continue with.
		let groupId: string | null = null;
		if (!dropIn) {
			const key = groupKey(serverId, runId);
			const joined = joinGroup(
				yield* runGroup(kit, end, now),
				{
					displayName: player.displayName,
					image: player.image,
					leader: party?.leaderId === steamId,
					steamId,
				},
				{
					_id: key,
					closedAt: null,
					endsAt: new Date(now + postMatchTuning.readyMs),
					expiresAt: new Date(now + postMatchTuning.windowMs),
					openedAt: new Date(now),
					outcome: null,
					playlistId,
					runId,
					serverId,
					state: "open",
				},
				now
			);
			if (joined) {
				yield* saveGroup(kit, joined);
				groupId = joined._id;
			}
		}
		const owner = party ? party.leaderId : steamId;
		const settings = yield* db(kit, (database) =>
			readSettings(database, steamId)
		);
		const queued = (yield* db(kit, (database) =>
			ticketsOf(database, [steamId], now)
		)).has(steamId);
		yield* saveRecord(kit, {
			_id: steamId,
			endedAt: new Date(now),
			expiresAt: new Date(now + postMatchTuning.windowMs),
			groupId,
			playlistId,
			requeue:
				owner === steamId && settings.autoQueue && !queued
					? startCountdown(now, playlistId, party?.partyId ?? null, "run_end")
					: null,
			runId,
			serverId,
			updatedAt: new Date(now),
		});
	});

/** A run whose rows were not written for this long ended some time ago. */
const RUN_FRESH_MS = 300_000;

/**
 * A merc's run ended (startRun), so it ended for the squad they played it
 * with. A merc with HTML MOTD off in TF2, or whose ticket failed, never asks
 * for an end screen: without this they were in no lobby group and the squad
 * went on without them (#221). Whoever played this run and is still on its
 * server joins the group too. Only while the group is open, so an old end
 * screen opened again changes nothing for the others; an Expedition has no
 * group. Answers the mercs whose run ended with this call.
 */
export const startSquad = (kit: PostMatchKit, end: RunEnd, now: number) =>
	Effect.gen(function* () {
		yield* startRun(kit, end, now);
		const { serverId } = end;
		const group = yield* runGroup(kit, end, now);
		if (group?.state !== "open" || group.endsAt.getTime() <= now) {
			return [end.steamId];
		}
		const rows = (yield* squadRows(kit, end)).filter(
			(row) =>
				row.syncedAt instanceof Date &&
				now - row.syncedAt.getTime() < RUN_FRESH_MS
		);
		const missing = squadSteamIds(rows).filter(
			(steamId) => steamId !== end.steamId && !group.memberIds.includes(steamId)
		);
		const here = [...(yield* stayingWith(kit, serverId, missing, now))];
		for (const steamId of here) {
			// Their own run id, where the squad does not share one.
			const own = rows.find((row) => row.steamId === steamId)?.runId;
			const runId = typeof own === "string" ? own : end.runId;
			yield* startRun(kit, { runId, serverId, steamId }, now);
		}
		return [end.steamId, ...here];
	});

/**
 * Starts the countdown when the merc turns the setting on after a run: they
 * lead (or are alone), hold no ticket, and are not ready in an open lobby
 * group.
 */
const startOnSetting = (kit: PostMatchKit, steamId: string, now: number) =>
	Effect.gen(function* () {
		const { group, own } = yield* groupOf(kit, steamId);
		if (
			!own ||
			now - own.endedAt.getTime() >= postMatchTuning.windowMs ||
			own.requeue?.state === "pending"
		) {
			return;
		}
		const party = yield* db(kit, (database) => partyOf(database, steamId, now));
		if (party && party.leaderId !== steamId) {
			return;
		}
		const tickets = yield* db(kit, (database) =>
			ticketsOf(database, [steamId], now)
		);
		const readyInGroup = group?.members.some(
			(member) => member.steamId === steamId && member.readyAt && !member.leftAt
		);
		if (tickets.has(steamId) || (group?.state === "open" && readyInGroup)) {
			return;
		}
		yield* saveRecord(kit, {
			...own,
			requeue: startCountdown(
				now,
				own.playlistId,
				party?.partyId ?? null,
				"setting"
			),
			updatedAt: new Date(now),
		});
	});

/** The setting changed: on starts a countdown after a run, off stops one. */
export const applySetting = (
	kit: PostMatchKit,
	steamId: string,
	on: boolean,
	now: number
) =>
	Effect.gen(function* () {
		if (on) {
			return yield* startOnSetting(kit, steamId, now);
		}
		const own = yield* recordOf(kit, steamId);
		if (own?.requeue?.state === "pending") {
			yield* saveRecord(kit, {
				...own,
				requeue: stopCountdown(own.requeue, now, "You turned auto-queue off"),
				updatedAt: new Date(now),
			});
		}
	});

/** The state a merc reads. */
export const stateOf = (kit: PostMatchKit, steamId: string, now: number) =>
	Effect.gen(function* () {
		const own = yield* recordOf(kit, steamId);
		const fresh =
			own && now - own.endedAt.getTime() < postMatchTuning.windowMs
				? own
				: null;
		const settings = yield* db(kit, (database) =>
			readSettings(database, steamId)
		);
		const party = yield* db(kit, (database) => partyOf(database, steamId, now));
		const leaderRecord =
			party && party.leaderId !== steamId
				? yield* recordOf(kit, party.leaderId)
				: null;
		const tickets = yield* db(kit, (database) =>
			ticketsOf(database, [steamId], now)
		);
		const group = yield* groupById(kit, fresh?.groupId ?? null);
		const player = yield* db(kit, (database) =>
			actingPlayer(database, steamId, now)
		);
		return postMatchState({
			autoQueue: settings.autoQueue,
			group,
			hasTicket: tickets.has(steamId),
			leaderRecord,
			now,
			own: fresh,
			party: party
				? {
						leaderId: party.leaderId,
						leaderName: party.leaderName,
						partyId: party.partyId,
						size: party.size,
					}
				: null,
			serversOpen: player?.mayQueue ?? false,
			staying:
				group?.state === "open"
					? yield* stayingWith(kit, group.serverId, group.memberIds, now)
					: new Set(),
			viewer: steamId,
		});
	});
