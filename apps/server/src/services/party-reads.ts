import type {
	PartyStatus,
	PlaylistEntry,
	PlaylistState,
	QueueSelection,
	RenownAdminConfig,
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

/** All a clear needs of a run: its row also holds the merc's whole run. */
const CLEAR_FIELDS: Readonly<Record<keyof ClearRow, 1>> = {
	completed: 1,
	map: 1,
	missionId: 1,
	mode: 1,
	playlistId: 1,
	stars: 1,
	syncedAt: 1,
};

/** The current window of every playlist, as admin's settings have it. */
const statesOf = (config: RenownAdminConfig, now: number) =>
	getPlaylistStates(new Date(now), config);

/** Every mission of these windows, in display order. */
const entriesOf = (states: readonly PlaylistState[]) =>
	states.flatMap((state) => state.current.entries);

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

	/**
	 * Admin's settings as they are now. Each call reads them again, so a staff
	 * change shows at once: read them once per answer and pass them on.
	 */
	const readConfig = readRenownConfig.pipe(
		Effect.provideService(Database, database)
	);

	/** The current window of every playlist, for the team size rules. */
	const currentStates = (now: number) =>
		Effect.map(readConfig, (config) => statesOf(config, now));

	/** Every mission that can be queued now, in display order. */
	const currentEntries = (now: number) =>
		Effect.map(currentStates(now), entriesOf);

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
		readConfig,
		(config) => effectiveTunables(config).party
	);

	/**
	 * The most mercs a party that queues for `selection` can hold now: the
	 * team of what it queues for, never past the admin's cap (party-size.ts).
	 */
	const capacityOf = (selection: QueueSelection, now: number) =>
		Effect.map(readConfig, (config) =>
			partyCapacity(
				statesOf(config, now),
				selection,
				effectiveTunables(config).party.maxMembers
			)
		);

	/**
	 * The entries each of these players has cleared in each entry's current
	 * round, and those only cleared in an earlier round (rotation-clears.ts).
	 * The players are read side by side: a party waits for one of them.
	 */
	const clearsFor = (
		steamIds: readonly string[],
		entries: readonly PlaylistEntry[],
		states: readonly PlaylistState[],
		now: number
	) =>
		Effect.gen(function* () {
			const starts = roundStarts(states);
			const schedule = entries
				.map((entry) => `${entry.id}@${starts.get(entry.id) ?? ""}`)
				.join();
			const clearsOf = Effect.fnUntraced(function* (steamId: string) {
				const known = clearedOf.get(steamId);
				const age = known ? now - known.at : -1;
				if (
					known &&
					known.schedule === schedule &&
					age >= 0 &&
					age < partyTuning.clearedMs
				) {
					return [steamId, known.clears] as const;
				}
				// A read that fails shows the mission as not cleared: it must
				// not take the party screen down.
				const rows = yield* database
					.run((db) =>
						db
							.collection<ClearRow>("renown_run_sessions")
							.find({ steamId }, { projection: { _id: 0, ...CLEAR_FIELDS } })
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
				return [steamId, clears] as const;
			});
			return new Map<string, EntryClears>(
				yield* Effect.forEach(steamIds, clearsOf, {
					concurrency: "unbounded",
				})
			);
		});

	/** The entries each of these players has cleared in this round. */
	const clearedFor = (
		steamIds: readonly string[],
		entries: readonly PlaylistEntry[],
		now: number
	) =>
		Effect.gen(function* () {
			const states = yield* currentStates(now);
			return clearedOnly(yield* clearsFor(steamIds, entries, states, now));
		});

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
			const shownIds = party ? party.memberIds : [player.steamId];
			// The config is read once for the whole answer (#780). What needs
			// nothing of the rest is read side by side (#986).
			const [invited, config, classes, settings] = yield* Effect.all(
				[
					store.parties((collection) =>
						collection.find({ inviteIds: player.steamId }).limit(10).toArray()
					),
					readConfig,
					// A read that fails names no classes: it must not take the
					// party screen down.
					database
						.run((db) => readPlayerClasses(db, shownIds))
						.pipe(Effect.orElseSucceed(() => new Map<string, TfClassId>())),
					settingsFor(shownIds),
				],
				{ concurrency: "unbounded" }
			);
			const states = statesOf(config, now);
			const [clears, detail] = yield* Effect.all(
				[
					clearsFor(shownIds, entriesOf(states), states, now),
					queue.detail(player.steamId),
				],
				{ concurrency: "unbounded" }
			);
			const cleared = clearedOnly(clears);
			// After the look at the queue, which may change what these find.
			const [queued, arrivedAt, inWave] = yield* Effect.all(
				[
					// A read that fails shows nobody in the queue.
					queue
						.queued(shownIds)
						.pipe(Effect.orElseSucceed((): ReadonlySet<string> => new Set())),
					party
						? arrivedAtOf(party, detail)
						: Effect.succeed<ReadonlyMap<string, string>>(new Map()),
					// Who is in a wave, so the leader's button is off and says why.
					// A read that fails leaves it on: the queue checks again.
					detail.queue
						? Effect.succeed<ReadonlySet<string>>(new Set())
						: database
								.run((db) => readInWave(db, shownIds, now))
								.pipe(
									Effect.orElseSucceed((): ReadonlySet<string> => new Set())
								),
				],
				{ concurrency: "unbounded" }
			);
			const shown = party
				? publicParty(
						party,
						player.steamId,
						cleared,
						now,
						classes,
						settings,
						arrivedAt,
						queued
					)
				: null;
			// Who to ask when no region suits every member's own limit.
			const block =
				detail.queue?.stage === "searching" && shown
					? pingLimitBlock(shown.members)
					: null;
			return {
				capacity: partyCapacity(
					states,
					party?.selection ?? ANY_MISSION,
					effectiveTunables(config).party.maxMembers
				),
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
