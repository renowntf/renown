import type { PlaylistId } from "@renown/game-data";
import { teamSize } from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import {
	closeGroup,
	type PartySince,
	partyOnServer,
	planGroup,
	readyElsewhere,
	readyMembers,
} from "../post-match-lobby";
import type { StoredGroup, StoredRequeue } from "../post-match-model";
import {
	settleCountdown,
	startCountdown,
	stopCountdown,
} from "../post-match-rules";
import {
	type ActingPlayer,
	actingPlayer,
	partyOf,
	postMatchPlayers,
	ticketsOf,
	withMatch,
} from "../post-match-store";
import {
	asPartyPlayer,
	fallBack,
	type PostMatchKit,
	playlistStates,
	queueFor,
	refusalOf,
	saveGroup,
	saveRecord,
	stayingWith,
} from "./post-match-run";

// Closing the lobby group of a run ("Continue with this lobby"): its ready
// mercs become one party, which is queued, or plays on where it is while the
// run's server still has some of them. The rules are post-match-lobby.ts.

const db = <A>(kit: PostMatchKit, run: (db: Db) => Promise<A>) =>
	kit.database.run(run);

/** Keeps on a ready merc's record what the lobby did for them. */
const noteLobby = (
	kit: PostMatchKit,
	steamId: string,
	requeue: StoredRequeue,
	now: number
) =>
	Effect.gen(function* () {
		const record = yield* db(kit, (database) =>
			postMatchPlayers(database).findOne({ _id: steamId })
		);
		if (record) {
			yield* saveRecord(kit, { ...record, requeue, updatedAt: new Date(now) });
		}
	});

const lobbyCountdown = (playlistId: PlaylistId, now: number) => ({
	...startCountdown(now, playlistId, null, "lobby"),
	dueAt: new Date(now),
});

/** The lobby queued the merc now, or the queue refused (`failure`). */
const queuedByLobby = (
	playlistId: PlaylistId,
	failure: string | null,
	now: number
) => settleCountdown(lobbyCountdown(playlistId, now), now, failure);

/**
 * The merc readied up and is still on the run's server: nothing is queued.
 * If they leave it while its crew hold lasts, their auto-queue starts, when
 * it is on (restartLeavers).
 */
const heldByCrew = (playlistId: PlaylistId, now: number): StoredRequeue => ({
	...stopCountdown(
		lobbyCountdown(playlistId, now),
		now,
		"Stayed on the server with the crew"
	),
	heldByCrew: true,
});

/**
 * Closes a lobby group: its ready mercs form one party (or go alone) and are
 * queued for the run's playlist; the others fall back to their own
 * auto-queue. A party with a merc still on the run's server is not queued: a
 * search could seat it on another server and pull them out of the crew they
 * play with. The server holds the slots of those who left (crew hold), so
 * they rejoin there, and the leader may still press Queue again. A merc who
 * went on in a party with someone else after readying stays in it. A refusal
 * of the queue is kept on the group's outcome.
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
		const staying = yield* stayingWith(
			kit,
			group.serverId,
			group.memberIds,
			now
		);
		const parties = new Map<string, PartySince>();
		for (const { steamId } of readyMembers(group)) {
			const party = yield* db(kit, (database) =>
				partyOf(database, steamId, now)
			);
			if (party) {
				parties.set(steamId, party.party.members);
			}
		}
		const elsewhere = readyElsewhere(group, parties);
		const plan = planGroup(
			group,
			withMatch(tickets, now),
			seats,
			staying,
			elsewhere
		);
		const { outcome } = plan;
		const { playlistId } = group;
		const playerOf = (steamId: string) =>
			db(kit, (database) => actingPlayer(database, steamId, now));
		if (outcome.party.length > 0 && outcome.partyLeader) {
			const onServer = partyOnServer(outcome).length > 0;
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
				failure = yield* refusalOf(
					kit.parties.assemble(
						asPartyPlayer(leader),
						members.map(asPartyPlayer)
					)
				);
				if (!(failure || onServer)) {
					failure = yield* queueFor(kit, leader, playlistId, now);
				}
			}
			if (failure) {
				outcome.failures[outcome.partyLeader] = failure;
			}
			if (failure || !onServer) {
				yield* noteLobby(
					kit,
					outcome.partyLeader,
					queuedByLobby(playlistId, failure, now),
					now
				);
			}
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
			failure ??= yield* queueFor(kit, player, playlistId, now);
			if (failure) {
				outcome.failures[steamId] = failure;
			}
			yield* noteLobby(
				kit,
				steamId,
				queuedByLobby(playlistId, failure, now),
				now
			);
		}
		const readied = new Set(
			readyMembers(group)
				.map((member) => member.steamId)
				.filter((steamId) => !elsewhere.has(steamId))
		);
		for (const steamId of outcome.stayed ?? []) {
			if (readied.has(steamId) && !outcome.failures[steamId]) {
				yield* noteLobby(kit, steamId, heldByCrew(playlistId, now), now);
			}
		}
		yield* saveGroup(kit, closeGroup(group, outcome, now));
		yield* fallBack(kit, plan.fallback, now);
	});
