import type {
	PartyStatus,
	PlaylistEntry,
	QueueSelection,
	TfClassId,
} from "@renown/game-data";
import {
	ANY_MISSION,
	effectiveTunables,
	getPlaylistStates,
	type MatchmakingSettings,
	partyCapacity,
	pingLimitBlock,
	roundStarts,
} from "@renown/game-data";
import { Clock, Effect, type Semaphore } from "effect";

import { readSettingsOf } from "../matchmaking-settings-store";
import { arrivalTimes, readArrivals } from "../party-arrivals";
import {
	type ClearRow,
	type EntryClears,
	entryClears,
	publicInvite,
	publicParty,
	type StoredParty,
} from "../party-rules";
import { readPlayerClasses } from "../player-class";
import { readRenownConfig } from "../store";
import { Database } from "./database";
import {
	type Failure,
	MEMORY,
	type PartyPlayer,
	partyTuning,
	type StatusAsk,
} from "./party-model";
import type { PartyStore } from "./party-store";
import type { QueueDetail } from "./queue";
import { readInWave, waveLine } from "./queue-wave";

/** The cleared entries as a map of player to entry ids of this round. */
function clearedOnly(clears: ReadonlyMap<string, EntryClears>) {
	return new Map<string, readonly string[]>(
		[...clears].map(([steamId, { cleared }]) => [steamId, cleared])
	);
}

/**
 * What a party change reads besides the party: the missions of today, the
 * matchmaking settings and clears of the members, and the status the player
 * sees. `change` runs one change at a time and answers with that status.
 */
export function makePartyReads(
	store: PartyStore,
	oneAtATime: Semaphore.Semaphore
) {
	const { database, queue } = store;
	/** Tells everyone the change reached but the player (queue-push.ts). */
	const tellOthers = (player: PartyPlayer) =>
		Effect.sync(() => store.news.send(player.steamId));
	/** The cleared entries of a player, for one schedule. */
	const clearedOf = new Map<
		string,
		{ at: number; clears: EntryClears; schedule: string }
	>();

	/** The current window of every playlist, for the team size rules. */
	const currentStates = (now: number) =>
		Effect.map(readRenownConfig, (config) =>
			getPlaylistStates(new Date(now), config)
		).pipe(Effect.provideService(Database, database));

	/** Every mission that can be queued now, in display order. */
	const currentEntries = (now: number) =>
		Effect.map(currentStates(now), (states) =>
			states.flatMap((state) => state.current.entries)
		);

	/**
	 * The matchmaking settings of these players. A read that fails counts as
	 * the defaults: it must not take a party screen down.
	 */
	const settingsFor = (steamIds: readonly string[]) =>
		database
			.run((db) => readSettingsOf(db, steamIds))
			.pipe(Effect.orElseSucceed(() => new Map<string, MatchmakingSettings>()));

	/** Admin's party size and invite caps (tunables `party`). */
	const partyCaps = Effect.map(
		readRenownConfig,
		(config) => effectiveTunables(config).party
	).pipe(Effect.provideService(Database, database));

	/**
	 * The most mercs a party that queues for `selection` can hold now: the
	 * team of what it queues for, never past the admin's cap (party-size.ts).
	 */
	const capacityOf = (selection: QueueSelection, now: number) =>
		Effect.gen(function* () {
			const caps = yield* partyCaps;
			return partyCapacity(
				yield* currentStates(now),
				selection,
				caps.maxMembers
			);
		});

	/**
	 * The entries each of these players has cleared in each entry's current
	 * round, and those only cleared in an earlier round (rotation-clears.ts).
	 */
	const clearsFor = (
		steamIds: readonly string[],
		entries: readonly PlaylistEntry[],
		now: number
	) =>
		Effect.gen(function* () {
			const starts = roundStarts(yield* currentStates(now));
			const schedule = entries
				.map((entry) => `${entry.id}@${starts.get(entry.id) ?? ""}`)
				.join();
			const result = new Map<string, EntryClears>();
			for (const steamId of steamIds) {
				const known = clearedOf.get(steamId);
				const age = known ? now - known.at : -1;
				if (
					known &&
					known.schedule === schedule &&
					age >= 0 &&
					age < partyTuning.clearedMs
				) {
					result.set(steamId, known.clears);
					continue;
				}
				// A read that fails shows the mission as not cleared: it must
				// not take the party screen down.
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
				const clears = entryClears(rows, entries, starts);
				if (clearedOf.size >= MEMORY) {
					clearedOf.clear();
				}
				clearedOf.set(steamId, { at: now, clears, schedule });
				result.set(steamId, clears);
			}
			return result;
		});

	/** The entries each of these players has cleared in this round. */
	const clearedFor = (
		steamIds: readonly string[],
		entries: readonly PlaylistEntry[],
		now: number
	) => Effect.map(clearsFor(steamIds, entries, now), clearedOnly);

	/**
	 * When each member of this party joined the server of its current match
	 * (party-arrivals.ts), never for a match on another server than the one
	 * the player's own ticket holds. A read that fails names nobody: it must
	 * not take the party screen down.
	 */
	const arrivedAtOf = (party: StoredParty, detail: QueueDetail) =>
		database
			.run((db) => readArrivals(db, party._id))
			.pipe(
				Effect.map((arrivals) =>
					arrivalTimes(
						arrivals,
						party.members,
						detail.queue?.match?.serverId ?? null
					)
				),
				Effect.orElseSucceed((): ReadonlyMap<string, string> => new Map())
			);

	/** The party, the invites and the queue of a player. */
	const status = (player: PartyPlayer, ask: StatusAsk = {}) =>
		Effect.gen(function* () {
			const now = yield* Clock.currentTimeMillis;
			const party = yield* oneAtATime.withPermits(1)(
				store
					.load(player, now, ask.idle === true)
					.pipe(Effect.ensuring(tellOthers(player)))
			);
			const invited = yield* store.parties((collection) =>
				collection.find({ inviteIds: player.steamId }).limit(10).toArray()
			);
			const entries = yield* currentEntries(now);
			const shownIds = party ? party.memberIds : [player.steamId];
			const clears = yield* clearsFor(shownIds, entries, now);
			const cleared = clearedOnly(clears);
			// A read that fails names no classes: it must not take the
			// party screen down.
			const classes = yield* database
				.run((db) => readPlayerClasses(db, shownIds))
				.pipe(Effect.orElseSucceed(() => new Map<string, TfClassId>()));
			const detail = yield* queue.detail(player.steamId);
			const settings = yield* settingsFor(shownIds);
			// A read that fails shows nobody in the queue.
			const queued = yield* queue
				.queued(shownIds)
				.pipe(Effect.orElseSucceed((): ReadonlySet<string> => new Set()));
			const shown = party
				? publicParty(
						party,
						player.steamId,
						cleared,
						now,
						classes,
						settings,
						yield* arrivedAtOf(party, detail),
						queued
					)
				: null;
			// Who to ask when no region suits every member's own limit.
			const block =
				detail.queue?.stage === "searching" && shown
					? pingLimitBlock(shown.members)
					: null;
			// Who is in a wave, so the leader's button is off and says why. A
			// read that fails leaves it on: the queue checks again.
			const inWave = detail.queue
				? new Set<string>()
				: yield* database
						.run((db) => readInWave(db, shownIds, now))
						.pipe(Effect.orElseSucceed((): ReadonlySet<string> => new Set()));
			return {
				capacity: yield* capacityOf(party?.selection ?? ANY_MISSION, now),
				conduct: detail.conduct,
				generatedAt: new Date(now).toISOString(),
				invites: invited.flatMap(
					(other) => publicInvite(other, player.steamId, now) ?? []
				),
				lobby: detail.lobby,
				me: {
					cleared: cleared.get(player.steamId) ?? [],
					clearedBefore: clears.get(player.steamId)?.before ?? [],
					displayName: player.displayName,
					image: player.image,
					playerClass: classes.get(player.steamId) ?? null,
					steamId: player.steamId,
				},
				open: player.mayQueue,
				party: shown,
				queue: detail.queue
					? { ...detail.queue, pingBlock: block?.reason ?? null }
					: null,
				rejoin: detail.rejoin,
				waveBlock: waveLine(party?.members ?? [player], inWave, player.steamId),
			} satisfies PartyStatus;
		});

	/** Runs one change one at a time, then answers with the new status. */
	const change = (
		player: PartyPlayer,
		run: (now: number) => Effect.Effect<void, Failure>
	) =>
		Effect.gen(function* () {
			const now = yield* Clock.currentTimeMillis;
			yield* oneAtATime.withPermits(1)(
				run(now).pipe(Effect.ensuring(tellOthers(player)))
			);
			return yield* status(player);
		});

	return {
		capacityOf,
		change,
		clearedFor,
		currentEntries,
		currentStates,
		partyCaps,
		settingsFor,
		status,
	};
}

export type PartyReads = ReturnType<typeof makePartyReads>;

/** The party documents and the reads that every party action works with. */
export type PartyKit = PartyStore & PartyReads;
