import type { PostMatchState } from "@renown/game-data";
import { Clock, Context, Effect, Layer, Semaphore } from "effect";

import { ApiError, type DatabaseError } from "../errors";
import { readSettings, saveSettings } from "../matchmaking-settings-store";
import {
	GROUP_GATHER_MS,
	groupDue,
	leaveGroup,
	readyUp,
} from "../post-match-lobby";
import { postMatchTuning, type StoredPostMatch } from "../post-match-model";
import {
	NO_RUN,
	queueAgainRefusal,
	settleCountdown,
	startCountdown,
	stopCountdown,
} from "../post-match-rules";
import {
	actingPlayer,
	ensurePostMatchIndexes,
	partyOf,
	postMatchGroups,
	postMatchPlayers,
	ticketsOf,
} from "../post-match-store";
import { Database } from "./database";
import { Parties } from "./party";
import type { PartyPlayer } from "./party-model";
import { formGroup } from "./post-match-lobby-run";
import {
	fallBack,
	keepAlive,
	noteSite,
	type PostMatchKit,
	queueFor,
	restartLeavers,
	runCountdown,
	saveGroup,
	saveRecord,
	stayingWith,
} from "./post-match-run";
import {
	applySetting,
	groupOf,
	type RunEnd,
	recordOf,
	startSquad,
	stateOf,
} from "./post-match-start";
import { Queue } from "./queue";

export type { RunEnd } from "./post-match-start";

type Failure = ApiError | DatabaseError;

/** How far back the sweep looks for groups that just gathered. */
const GATHER_SPAN_MS = 5000;

/**
 * After a run (game-data post-match.ts): the auto-queue countdown and the
 * lobby group of everyone who played it. A game server says a merc's run
 * ended when it opens their end screen; the merc's site reads and changes
 * the state; and a sweep, every second, queues countdowns that ran out,
 * closes groups whose timer ran out, or that just gathered with everyone
 * ready, and keeps the tickets it made alive.
 *
 * Every change runs one at a time, for one API process, as the queue does.
 * The pure rules are post-match-rules.ts and post-match-lobby.ts; what runs
 * without a request is post-match-run.ts and post-match-lobby-run.ts.
 */
export class PostMatch extends Context.Service<
	PostMatch,
	{
		/**
		 * A merc's run ended: their record, countdown and lobby group, and those
		 * of the run's other mercs still on the server. Answers who they are.
		 */
		runEnded(end: RunEnd): Effect.Effect<readonly string[], DatabaseError>;
		/** The state a merc reads. Asking notes that their site is open. */
		view(steamId: string): Effect.Effect<PostMatchState, DatabaseError>;
		/** Turns the merc's auto-queue setting on or off. */
		setAutoQueue(
			steamId: string,
			on: boolean
		): Effect.Effect<PostMatchState, DatabaseError>;
		/** The setting was saved elsewhere (the settings dialog). */
		settingChanged(
			steamId: string,
			on: boolean
		): Effect.Effect<void, DatabaseError>;
		cancel(steamId: string): Effect.Effect<PostMatchState, Failure>;
		queueAgain(player: PartyPlayer): Effect.Effect<PostMatchState, Failure>;
		ready(steamId: string): Effect.Effect<PostMatchState, Failure>;
		leave(steamId: string): Effect.Effect<PostMatchState, Failure>;
		/** Runs whatever is due now. The API calls it every second. */
		readonly sweep: Effect.Effect<void, DatabaseError>;
	}
>()("renown/server/PostMatch") {
	static readonly layer = Layer.effect(
		PostMatch,
		Effect.gen(function* () {
			const kit: PostMatchKit = {
				database: yield* Database,
				parties: yield* Parties,
				queue: yield* Queue,
				sites: new Map(),
			};
			const serial = (yield* Semaphore.make(1)).withPermits(1);
			let indexed = false;
			let swept = Number.NEGATIVE_INFINITY;
			let keptAlive = Number.NEGATIVE_INFINITY;
			const db = kit.database.run;

			const ensureIndexes = Effect.gen(function* () {
				if (!indexed) {
					yield* db(ensurePostMatchIndexes);
					indexed = true;
				}
			});
			const refuse = (status: number, message: string) =>
				Effect.fail(new ApiError({ message, status }));

			/** Whatever is due now, at most once a second. */
			const sweepNow = (now: number) =>
				Effect.gen(function* () {
					const since = now - swept;
					if (since >= 0 && since < 1000) {
						return;
					}
					swept = now;
					const due = yield* db((database) =>
						postMatchPlayers(database)
							.find({
								"requeue.dueAt": { $lte: new Date(now) },
								"requeue.state": "pending",
							})
							.limit(50)
							.toArray()
					);
					for (const record of due) {
						yield* runCountdownSafely(record, now);
					}
					const closing = yield* db((database) =>
						postMatchGroups(database)
							.find({ endsAt: { $lte: new Date(now) }, state: "open" })
							.limit(20)
							.toArray()
					);
					// Groups that just gathered: everyone may have readied meanwhile.
					// A few seconds of span, in case a sweep came late.
					const gathered = yield* db((database) =>
						postMatchGroups(database)
							.find({
								endsAt: { $gt: new Date(now) },
								openedAt: {
									$gt: new Date(now - GROUP_GATHER_MS - GATHER_SPAN_MS),
									$lte: new Date(now - GROUP_GATHER_MS),
								},
								state: "open",
							})
							.limit(20)
							.toArray()
					);
					for (const group of gathered) {
						const staying = yield* stayingWith(
							kit,
							group.serverId,
							group.memberIds,
							now
						);
						if (groupDue(group, now, staying)) {
							closing.push(group);
						}
					}
					for (const group of closing) {
						yield* formGroup(kit, group, now).pipe(
							Effect.catchTag("DatabaseError", (error) =>
								Effect.logWarning("A lobby group did not close", error.cause)
							)
						);
					}
					const sinceKept = now - keptAlive;
					if (sinceKept < 0 || sinceKept >= postMatchTuning.keepAliveEveryMs) {
						keptAlive = now;
						yield* keepAlive(kit, now);
						yield* restartLeavers(kit, now);
					}
				});

			const runCountdownSafely = (record: StoredPostMatch, now: number) =>
				runCountdown(kit, record, now).pipe(
					Effect.catchTag("DatabaseError", (error) =>
						Effect.logWarning("An auto-queue did not run", error.cause)
					)
				);

			/** A change one at a time, then the state after it. */
			const act = <E>(
				steamId: string,
				run: (now: number) => Effect.Effect<void, E>
			) =>
				serial(
					Effect.gen(function* () {
						const now = yield* Clock.currentTimeMillis;
						yield* ensureIndexes;
						yield* sweepNow(now);
						yield* run(now);
						return yield* stateOf(kit, steamId, now);
					})
				);

			return PostMatch.of({
				cancel: (steamId) =>
					act(steamId, (now) =>
						Effect.gen(function* () {
							const own = yield* recordOf(kit, steamId);
							if (own?.requeue?.state === "pending") {
								yield* saveRecord(kit, {
									...own,
									requeue: stopCountdown(
										own.requeue,
										now,
										"You cancelled the auto-queue"
									),
									updatedAt: new Date(now),
								});
								return;
							}
							const party = yield* db((database) =>
								partyOf(database, steamId, now)
							);
							if (party && party.leaderId !== steamId) {
								return yield* refuse(
									403,
									"Only the party leader can stop the party's auto-queue. Leave the party to stay out."
								);
							}
							return yield* refuse(409, "No auto-queue is counting down");
						})
					),
				leave: (steamId) =>
					act(steamId, (now) =>
						Effect.gen(function* () {
							const { group } = yield* groupOf(kit, steamId);
							const change = leaveGroup(group, steamId, now);
							if (!change.ok) {
								return yield* refuse(change.status, change.message);
							}
							yield* saveGroup(kit, change.group);
							// Leaving starts the auto-queue again, if it is on.
							yield* fallBack(kit, [steamId], now);
							const staying = yield* stayingWith(
								kit,
								change.group.serverId,
								change.group.memberIds,
								now
							);
							if (groupDue(change.group, now, staying)) {
								yield* formGroup(kit, change.group, now);
							}
						})
					),
				queueAgain: (player) =>
					act(player.steamId, (now) =>
						Effect.gen(function* () {
							const { group, own } = yield* groupOf(kit, player.steamId);
							const refusal = queueAgainRefusal(
								own,
								group,
								player.steamId,
								now
							);
							if (refusal || !own) {
								return yield* refuse(409, refusal ?? NO_RUN);
							}
							if (
								(yield* db((database) =>
									ticketsOf(database, [player.steamId], now)
								)).has(player.steamId)
							) {
								return yield* refuse(409, "You are in the queue already");
							}
							const actor = yield* db((database) =>
								actingPlayer(database, player.steamId, now)
							);
							const failure = yield* queueFor(
								kit,
								actor ? { ...actor, ...player, allowed: actor.allowed } : null,
								own.playlistId,
								now
							);
							if (failure) {
								return yield* refuse(409, failure);
							}
							yield* saveRecord(kit, {
								...own,
								requeue: settleCountdown(
									{
										...startCountdown(now, own.playlistId, null, "setting"),
										dueAt: new Date(now),
									},
									now,
									null
								),
								updatedAt: new Date(now),
							});
						})
					),
				ready: (steamId) =>
					act(steamId, (now) =>
						Effect.gen(function* () {
							const { group, own } = yield* groupOf(kit, steamId);
							const change = readyUp(group, steamId, now);
							if (!change.ok) {
								return yield* refuse(change.status, change.message);
							}
							yield* saveGroup(kit, change.group);
							// A ready-up holds the merc's own countdown.
							if (own?.requeue?.state === "pending") {
								yield* saveRecord(kit, {
									...own,
									requeue: stopCountdown(
										own.requeue,
										now,
										"You readied up with the lobby",
										true
									),
									updatedAt: new Date(now),
								});
							}
							const staying = yield* stayingWith(
								kit,
								change.group.serverId,
								change.group.memberIds,
								now
							);
							if (groupDue(change.group, now, staying)) {
								yield* formGroup(kit, change.group, now);
							}
						})
					),
				runEnded: (end) =>
					serial(
						Effect.gen(function* () {
							yield* ensureIndexes;
							return yield* startSquad(
								kit,
								end,
								yield* Clock.currentTimeMillis
							);
						})
					),
				setAutoQueue: (steamId, on) =>
					act(steamId, (now) =>
						Effect.gen(function* () {
							const settings = yield* db((database) =>
								readSettings(database, steamId)
							);
							yield* db((database) =>
								saveSettings(
									database,
									steamId,
									{ ...settings, autoQueue: on },
									new Date(now)
								)
							);
							yield* applySetting(kit, steamId, on, now);
						})
					),
				settingChanged: (steamId, on) =>
					serial(
						Effect.flatMap(Clock.currentTimeMillis, (now) =>
							applySetting(kit, steamId, on, now)
						)
					),
				sweep: serial(
					Effect.gen(function* () {
						yield* ensureIndexes;
						yield* sweepNow(yield* Clock.currentTimeMillis);
					})
				),
				view: (steamId) =>
					act(steamId, (now) => Effect.sync(() => noteSite(kit, steamId, now))),
			});
		})
	);
}
