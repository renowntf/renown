import { gauntletRunDepth, isObjectivePlaylistId } from "@renown/game-data";
import { Effect } from "effect";
import type { Collection, Document } from "mongodb";

import { upsertOnce } from "../lib/mongo-once";
import {
	mercCompletedRun,
	mercHoldsWaveRecord,
	type RenownSyncPayload,
} from "../renown-sync-schema";
import { readServerAccess } from "../server-access-store";
import { Database } from "../services/database";

// The run a sync reports: the merc's row of it, their best wave and their
// fastest clear.

type RunReport = NonNullable<RenownSyncPayload["run"]>;

/**
 * Adds the row of `key`, or sets `fields` on the one there while it still
 * matches `over`. Both writes are atomic, so of two reports at once the one
 * `over` favours stays, in any order. `first` goes only into a new row.
 */
async function addOrReplace(
	collection: Collection,
	key: Document,
	over: Document,
	fields: Document,
	first: Document = {}
): Promise<void> {
	const added = await upsertOnce(() =>
		collection.updateOne(
			key,
			{ $setOnInsert: { ...fields, ...first, firstSeenAt: new Date() } },
			{ upsert: true }
		)
	);
	if (added.upsertedCount === 0) {
		await collection.updateOne({ ...key, ...over }, { $set: fields });
	}
}

/** The fields one merc's row of a run keeps from this sync. */
function runSessionFields(
	sync: RenownSyncPayload,
	run: RunReport,
	displayName: string,
	syncedAt: Date
) {
	// A won Raid, Escort, Civilian or Defend the Fort run (#948). `completed`
	// stays false: the merc cleared no mission.
	const objectiveWin =
		sync.playlistId && isObjectivePlaylistId(sync.playlistId) && !run.invalid
			? run.objectiveWin
			: undefined;
	return {
		// The merc's part in the run, for the squad on the end screen. A plugin
		// older than the fields leaves what an earlier report set in place.
		...(run.classId ? { classId: run.classId } : {}),
		// Their AFK time (run-afk.ts). A plugin from before it sends none.
		...(run.afk ? { afk: run.afk } : {}),
		// Their canteens by kind (canteens.ts). An older plugin sends none, and
		// the run then has the scoreboard's totals alone.
		...(run.canteens === undefined ? {} : { canteens: run.canteens }),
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
		squadCompleted: run.completed || objectiveWin !== undefined,
		...(objectiveWin ? { objectiveWin } : {}),
		// A cheat was used (#485). Always written: a mission started over under
		// the same run id counts again.
		invalid: run.invalid ?? false,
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
		// The squad's run a merc's own session is part of, for the run totals
		// (run-stats.ts).
		...(run.squadRun ? { squadRun: run.squadRun } : {}),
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
 * Blitz starts at a late wave, Raid, Escort, Civilian and Defend the Fort end
 * on a timed objective, and Gauntlet has perks and its own board, so their
 * waves and clear times are not comparable with full runs and stay off those
 * leaderboards.
 */
function keepsRunRecords(playlistId: RenownSyncPayload["playlistId"]): boolean {
	return !(
		playlistId === "blitz" ||
		playlistId === "gauntlet" ||
		(playlistId && isObjectivePlaylistId(playlistId))
	);
}

/**
 * Keeps the merc's row of the run and their records. A `late` snapshot, one
 * refused as stale, may hold the only report of a run's end: it adds the row
 * or goes over an older report, never over a newer one.
 */
export function recordRun(
	sync: RenownSyncPayload,
	displayName: string,
	syncedAt: Date,
	late: boolean
) {
	return Effect.gen(function* () {
		const run = sync.run;
		if (!run) {
			return;
		}
		const database = yield* Database;
		yield* database.run(async (db) => {
			const sessions = db.collection("renown_run_sessions");
			const key = {
				runId: run.runId,
				serverId: sync.serverId,
				steamId: sync.steamId,
			};
			const access = await readServerAccess(db, sync.serverId);
			const fields = {
				...runSessionFields(sync, run, displayName, syncedAt),
				// Set once and never cleared: the row keeps how the run was
				// played when the server's flag changes later.
				...(access.private ? { private: true } : {}),
			};
			const older = { syncedAt: { $lt: syncedAt } };
			// When the row got to its depth, for a tie on the Gauntlet board: the
			// reports after it keep the time (#696).
			const first = "depth" in fields ? { depthAt: syncedAt } : {};
			if ("depth" in fields) {
				await sessions.updateOne(
					{ ...key, ...(late ? older : {}), depth: { $lt: fields.depth } },
					{ $set: first }
				);
			}
			if (late) {
				await addOrReplace(sessions, key, older, fields, first);
				return;
			}
			await upsertOnce(() =>
				sessions.updateOne(
					key,
					{
						$set: fields,
						$setOnInsert: { ...first, firstSeenAt: new Date() },
					},
					{ upsert: true }
				)
			);
		});

		if (!keepsRunRecords(sync.playlistId)) {
			return;
		}
		const record = (
			scope: "mission" | "wave",
			unit: string,
			value: number,
			beats: "$gt" | "$lt"
		) =>
			database.run((db) =>
				addOrReplace(
					db.collection("renown_leaderboard_entries"),
					{ mapId: sync.map, mode: sync.mode, scope, steamId: sync.steamId },
					{ value: { [beats]: value } },
					{ displayName, unit, updatedAt: new Date(), value }
				)
			);
		// Records count only the waves and runs the merc was there for from
		// start to clear.
		if (mercHoldsWaveRecord(run)) {
			yield* record("wave", "waves", run.wave, "$lt");
		}
		if (mercCompletedRun(run)) {
			yield* record("mission", "seconds", run.durationSeconds, "$gt");
		}
	});
}
