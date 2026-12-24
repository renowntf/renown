import {
	gauntletRunDepth,
	getCasualProgression,
	isObjectivePlaylistId,
} from "@renown/game-data";
import { Effect } from "effect";

import { noteMercRegistered } from "../auto-register";
import { refreshSteamCountries } from "../country-store";
import { nonNegativeNumber } from "../domain";
import { orUnavailable, refuse } from "../http";
import { isDuplicateKey } from "../lib/mongo-once";
import { recordPlayedClass } from "../player-class";
import { latestServerProgress, tokenTotal } from "../progress-reads";
import {
	mercCompletedRun,
	mercHoldsWaveRecord,
	type RenownSyncPayload,
} from "../renown-sync-schema";
import { Database } from "../services/database";
import { recordStatTotals } from "../stat-totals-store";
import { readSteamCountries } from "../steam-friends";
import { noteMercJoined } from "../steam-loadout-cache";
import { recordGameLoadout, recordLastRun } from "../tf-loadout-store";

// The first part of keeping a sync: the merc's progress on this server, the
// level boards, what the merc wears and plays, the run and its records.

type RunReport = NonNullable<RenownSyncPayload["run"]>;

interface BoardFilter {
	mapId: string;
	mode: string;
	scope: string;
}

/** The name a sync's rows carry until the merc's Steam name is read. */
export function syncDisplayName(steamId: string): string {
	return `Steam ${steamId.slice(-6)}`;
}

/** Writes and reads one merc's leaderboard rows. */
function leaderboardRows(steamId: string, displayName: string) {
	return {
		/** Writes one leaderboard row for this merc. */
		rank: (
			filter: BoardFilter,
			unit: string,
			value: number,
			extra: Readonly<Record<string, unknown>> = {}
		) =>
			Effect.gen(function* () {
				yield* (yield* Database).run((db) =>
					db.collection("renown_leaderboard_entries").updateOne(
						{ ...filter, steamId },
						{
							$set: {
								displayName,
								unit,
								updatedAt: new Date(),
								value,
								...extra,
							},
							$setOnInsert: { firstSeenAt: new Date() },
						},
						{ upsert: true }
					)
				);
			}),
		/** The value this merc already holds on one leaderboard. */
		ranked: (filter: BoardFilter) =>
			Effect.gen(function* () {
				const entry = yield* (yield* Database).run((db) =>
					db
						.collection("renown_leaderboard_entries")
						.findOne({ ...filter, steamId })
				);
				return entry && typeof entry.value === "number"
					? entry.value
					: undefined;
			}),
	};
}

/** The fields one merc's row of a run keeps from this sync. */
function runSessionFields(
	sync: RenownSyncPayload,
	run: RunReport,
	displayName: string,
	syncedAt: Date
) {
	return {
		// The merc's part in the run, for the squad on the end screen. A plugin
		// older than the fields leaves what an earlier report set in place.
		...(run.classId ? { classId: run.classId } : {}),
		// Their AFK time (run-afk.ts). A plugin from before it sends none.
		...(run.afk ? { afk: run.afk } : {}),
		...(run.damage === undefined ? {} : { damage: run.damage }),
		...(run.healing === undefined ? {} : { healing: run.healing }),
		...(run.robots === undefined ? {} : { robots: run.robots }),
		// The merc's full MvM scoreboard for the run (mvm-stats.ts
		// RUN_STAT_KEYS), for the run debrief. An older plugin sends none.
		...(run.scoreboard === undefined ? {} : { scoreboard: run.scoreboard }),
		// Whether the run counts for this merc: what run stats, mission
		// progress, Tour of Duty and the records read. `squadCompleted` is the
		// squad's result. An older plugin's report has no completedRun, and the
		// squad's result stands.
		completed: mercCompletedRun(run),
		squadCompleted: run.completed,
		...(run.wavesCompleted === undefined
			? {}
			: { wavesCompleted: run.wavesCompleted }),
		// Short-handed for a wave (short-handed.ts): the run still counts,
		// records mark it.
		...(run.shortHanded === undefined
			? {}
			: {
					lowestTeamSize: run.lowestTeamSize ?? null,
					shortHanded: run.shortHanded,
				}),
		// The most mercs on RED at once (Big Squad).
		...(run.squadSize === undefined ? {} : { squadSize: run.squadSize }),
		...(sync.playlistId === "gauntlet" ? { depth: gauntletRunDepth(run) } : {}),
		// The generated mission's seed (gauntlet-procgen.ts), for the board.
		...(sync.playlistId === "gauntlet" && run.seed ? { seed: run.seed } : {}),
		// The side of an AOT mission (#177).
		...(run.aotSide ? { aotSide: run.aotSide } : {}),
		displayName,
		ducksEarned: run.ducksEarned,
		durationSeconds: run.durationSeconds,
		map: sync.map,
		missionId: run.missionId,
		mode: sync.mode,
		playlistId: sync.playlistId ?? null,
		stars: run.stars,
		stats: sync.stats,
		syncedAt,
		wave: run.wave,
		waveStars: run.waveStars,
	};
}

/**
 * Blitz starts at a late wave, Raid and Escort end on a 10 minute objective,
 * and Gauntlet has perks and its own board, so their waves and clear times
 * are not comparable with full runs and stay off those leaderboards.
 */
function keepsRunRecords(playlistId: RenownSyncPayload["playlistId"]): boolean {
	return !(
		playlistId === "blitz" ||
		playlistId === "gauntlet" ||
		(playlistId && isObjectivePlaylistId(playlistId))
	);
}

/** What the merc wears and plays, each kept on its own: losing one never costs the sync. */
function recordMercKit(sync: RenownSyncPayload, syncedAt: Date, now: number) {
	return Effect.gen(function* () {
		const database = yield* Database;
		// The merc's Steam profile country for the country boards
		// (country-store.ts), at most once a day. It runs on its own: it never
		// slows or fails the sync.
		yield* database.run(async (db) => {
			void refreshSteamCountries(
				db,
				[sync.steamId],
				new Date(now),
				readSteamCountries
			).catch(() => 0);
		});

		// The class the merc is on, for the squad lineup of a party. Losing it
		// costs a model in the lobby, never the sync.
		const playerClass = sync.playerClass;
		if (playerClass && /^[0-9]{17}$/.test(sync.steamId)) {
			yield* database
				.run((db) => recordPlayedClass(db, sync.steamId, playerClass, syncedAt))
				.pipe(
					Effect.tapError(() =>
						Effect.logWarning("Renown could not keep a merc's class")
					),
					Effect.orElseSucceed(() => undefined)
				);
		}

		// What the merc wears in TF2 and the upgrades they ended a run with,
		// for the site's Loadout. Losing them costs the Loadout a stand-in,
		// never the sync.
		const tfLoadout = sync.tfLoadout;
		const upgrades = sync.upgrades;
		if ((tfLoadout || upgrades) && /^[0-9]{17}$/.test(sync.steamId)) {
			yield* database
				.run(async (db) => {
					if (tfLoadout) {
						await recordGameLoadout(db, sync.steamId, tfLoadout, syncedAt);
					}
					if (upgrades) {
						await recordLastRun(db, sync.steamId, upgrades, syncedAt);
					}
				})
				.pipe(
					Effect.tapError(() =>
						Effect.logWarning("Renown could not keep a merc's TF2 loadout")
					),
					Effect.orElseSucceed(() => undefined)
				);
		}
		// The first sync of a session counts as a join: a Steam loadout read in
		// the background, at most once in six hours.
		yield* database
			.run(async (db) => noteMercJoined(db, sync.steamId, now))
			.pipe(Effect.ignore);
		// A merc already on a server when this shipped registers on a sync.
		yield* database
			.run(async (db) => noteMercRegistered(db, sync.steamId, now))
			.pipe(Effect.ignore);
	});
}

/**
 * Keeps the sync's progress, boards, kit and run. Refuses a stale snapshot
 * (409). Answers what this server reported before, for community goals and
 * daily orders to count only what is new, and the merc's progress with all
 * their XP added up.
 */
export function recordSyncProgress(
	sync: RenownSyncPayload,
	seasonNumber: number,
	currentSeasonNumber: number,
	now: number
) {
	return Effect.gen(function* () {
		const database = yield* Database;
		const displayName = syncDisplayName(sync.steamId);
		const syncedAt = new Date(sync.syncedAt);
		const { rank, ranked } = leaderboardRows(sync.steamId, displayName);

		yield* database.run((db) =>
			db
				.collection("renown_server_progress")
				.createIndex({ serverId: 1, steamId: 1 }, { unique: true })
		);
		const existing = yield* database.run((db) =>
			db
				.collection("renown_server_progress")
				.findOne(
					{ serverId: sync.serverId, steamId: sync.steamId },
					{ projection: { inventory: 1, sequence: 1, stats: 1 } }
				)
		);
		if (
			existing &&
			typeof existing.sequence === "number" &&
			sync.sequence <= existing.sequence
		) {
			return yield* refuse(409, "Stale sync snapshot");
		}
		const previousStats: Record<string, unknown> | null =
			existing && typeof existing.stats === "object" && existing.stats !== null
				? (existing.stats as Record<string, unknown>)
				: null;
		// The snapshot is kept only over an older one. When the upsert meets
		// the row's unique key, a snapshot of the same server and merc landed
		// since the read above: an older one is replaced (the two raced to
		// make the row), a newer one makes this one stale, a 409.
		const kept = yield* database.run(async (db) => {
			const progress = db.collection("renown_server_progress");
			const filter = {
				sequence: { $lt: sync.sequence },
				serverId: sync.serverId,
				steamId: sync.steamId,
			};
			const update = {
				$set: {
					contracts: sync.contracts,
					// A plugin older than the field leaves the last reported
					// inventory in place.
					...(sync.inventory ? { inventory: sync.inventory } : {}),
					map: sync.map,
					mode: sync.mode,
					receivedAt: new Date(now),
					seasonNumber,
					sequence: sync.sequence,
					stats: sync.stats,
					syncedAt,
					xp: sync.xp,
				},
				$setOnInsert: { firstSeenAt: new Date() },
			};
			try {
				await progress.updateOne(filter, update, { upsert: true });
				return true;
			} catch (error) {
				if (!isDuplicateKey(error)) {
					throw error;
				}
			}
			const again = await progress.updateOne(filter, update);
			return again.matchedCount === 1;
		});
		if (!kept) {
			return yield* refuse(409, "Stale sync snapshot");
		}
		// A server that held tokens for the merc now reports none (#273). Kept
		// apart with what it held, so a loss like #262's can be traced and put
		// back. Spending them all in game looks the same: the row says which.
		const tokensBefore = tokenTotal(existing?.inventory);
		if (
			sync.inventory &&
			tokensBefore > 0 &&
			tokenTotal(sync.inventory) === 0
		) {
			yield* Effect.logWarning(
				"Renown: a game server reports none of a merc's tokens",
				{ serverId: sync.serverId, tokensBefore }
			);
			yield* database
				.run((db) =>
					db.collection("renown_inventory_drops").insertOne({
						at: new Date(now),
						before: existing?.inventory,
						sequence: sync.sequence,
						serverId: sync.serverId,
						steamId: sync.steamId,
					})
				)
				.pipe(Effect.ignore);
		}
		// The merc's MvM stat totals and stat boards grow by what this report
		// adds (stat-totals-store.ts). Losing it costs the sync nothing: the
		// next report counts its growth from the last report counted.
		yield* database
			.run((db) =>
				recordStatTotals(db, {
					now: syncedAt,
					previousStats,
					seasonNumber,
					sequence: sync.sequence,
					serverId: sync.serverId,
					stats: sync.stats,
					steamId: sync.steamId,
				})
			)
			.pipe(
				Effect.tapError(() =>
					Effect.logWarning("Renown could not add a merc's MvM stat totals")
				),
				Effect.orElseSucceed(() => undefined)
			);

		yield* database.run((db) =>
			db
				.collection("renown_leaderboard_entries")
				.createIndex(
					{ mapId: 1, mode: 1, scope: 1, steamId: 1 },
					{ unique: true }
				)
		);
		// The level boards rank the merc's one level, from the XP of every
		// server and the site (#133). A game server still counting last season
		// leaves this season's board alone.
		const total = yield* database.run((db) =>
			latestServerProgress(db, sync.steamId, currentSeasonNumber)
		);
		const answer = { previousStats, total };
		const global = { mapId: "global", mode: "global" };
		if (seasonNumber === currentSeasonNumber) {
			const xp = nonNegativeNumber(total?.xp?.season);
			yield* rank(
				{ ...global, scope: "season" },
				"level",
				getCasualProgression(xp).level,
				{ seasonNumber, xp }
			);
		}
		const careerXp = nonNegativeNumber(total?.xp?.career);
		yield* rank(
			{ ...global, scope: "career" },
			"level",
			getCasualProgression(careerXp).level,
			{ xp: careerXp }
		);

		yield* recordMercKit(sync, syncedAt, now);

		const run = sync.run;
		if (!run) {
			return answer;
		}
		yield* database.run(async (db) => {
			const sessions = db.collection("renown_run_sessions");
			await sessions.createIndex(
				{ runId: 1, serverId: 1, steamId: 1 },
				{ unique: true }
			);
			await sessions.updateOne(
				{ runId: run.runId, serverId: sync.serverId, steamId: sync.steamId },
				{
					$set: runSessionFields(sync, run, displayName, syncedAt),
					$setOnInsert: { firstSeenAt: new Date() },
				},
				{ upsert: true }
			);
		});

		if (!keepsRunRecords(sync.playlistId)) {
			return answer;
		}
		const waveBoard = { mapId: sync.map, mode: sync.mode, scope: "wave" };
		const bestWave = yield* ranked(waveBoard);
		// Records count only the waves and runs the merc was there for from
		// start to clear.
		if (
			(bestWave === undefined || run.wave > bestWave) &&
			mercHoldsWaveRecord(run)
		) {
			yield* rank(waveBoard, "waves", run.wave);
		}
		if (mercCompletedRun(run)) {
			const missionBoard = {
				mapId: sync.map,
				mode: sync.mode,
				scope: "mission",
			};
			const fastest = yield* ranked(missionBoard);
			if (fastest === undefined || run.durationSeconds < fastest) {
				yield* rank(missionBoard, "seconds", run.durationSeconds);
			}
		}
		return answer;
	}).pipe(orUnavailable("Could not persist sync payload"));
}
