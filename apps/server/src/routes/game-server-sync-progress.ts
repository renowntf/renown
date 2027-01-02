import { getCasualProgression } from "@renown/game-data";
import { Effect } from "effect";

import type { EarlierReport } from "../account-history/sync-changes";
import { noteMercRegistered } from "../auto-register";
import { refreshSteamCountries } from "../country-store";
import { nonNegativeNumber } from "../domain";
import { orUnavailable, refuse } from "../http";
import { logInventoryChange } from "../inventory-log";
import { isDuplicateKey, upsertOnce } from "../lib/mongo-once";
import { softly } from "../lib/or-default";
import { type StepTimes, timed } from "../lib/step-times";
import { recordPlayedClass } from "../player-class";
import { latestServerProgress, tokenTotal } from "../progress-reads";
import { formerStats } from "../renamed-servers";
import type { RenownSyncPayload } from "../renown-sync-schema";
import { Database } from "../services/database";
import { recordStatTotals } from "../stat-totals-store";
import { readSteamCountries } from "../steam-friends";
import { noteMercJoined } from "../steam-loadout-cache";
import { recordGameLoadout, recordLastRun } from "../tf-loadout-store";
import { recordRun } from "./game-server-sync-run";

// The first part of keeping a sync: the merc's progress on this server, the
// level boards, what the merc wears and plays. The run and its records are in
// game-server-sync-run.ts.

interface BoardFilter {
	mapId: string;
	mode: string;
	scope: string;
}

/** The name a sync's rows carry until the merc's Steam name is read. */
export function syncDisplayName(steamId: string): string {
	return `Steam ${steamId.slice(-6)}`;
}

/** Writes one merc's leaderboard rows. */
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
					upsertOnce(() =>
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
					)
				);
			}),
	};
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
 * (409), of which only the run is kept. Answers what this server reported
 * before, for community goals and daily orders to count only what is new, and
 * the merc's progress with all their XP added up. `times` gets how long each
 * part took.
 */
export function recordSyncProgress(
	sync: RenownSyncPayload,
	seasonNumber: number,
	currentSeasonNumber: number,
	now: number,
	times: StepTimes
) {
	return Effect.gen(function* () {
		const database = yield* Database;
		const displayName = syncDisplayName(sync.steamId);
		const syncedAt = new Date(sync.syncedAt);
		const { rank } = leaderboardRows(sync.steamId, displayName);

		const existing = yield* database
			.run((db) =>
				db.collection("renown_server_progress").findOne(
					{ serverId: sync.serverId, steamId: sync.steamId },
					{
						projection: {
							inventory: 1,
							receivedAt: 1,
							sequence: 1,
							stats: 1,
							syncedAt: 1,
							xp: 1,
						},
					}
				)
			)
			.pipe(timed(times, "read"));
		if (
			existing &&
			typeof existing.sequence === "number" &&
			sync.sequence <= existing.sequence
		) {
			yield* recordRun(sync, displayName, syncedAt, true);
			return yield* refuse(409, "Stale sync snapshot");
		}
		const previousStats: Record<string, unknown> | null =
			existing && typeof existing.stats === "object" && existing.stats !== null
				? (existing.stats as Record<string, unknown>)
				: yield* database.run((db) => formerStats(db, sync));
		// The snapshot is kept only over an older one. When the upsert meets
		// the row's unique key, a snapshot of the same server and merc landed
		// since the read above: an older one is replaced (the two raced to
		// make the row), a newer one makes this one stale, a 409.
		const kept = yield* database
			.run(async (db) => {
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
			})
			.pipe(timed(times, "keep"));
		if (!kept) {
			yield* recordRun(sync, displayName, syncedAt, true);
			return yield* refuse(409, "Stale sync snapshot");
		}
		// What changed in the inventory, for support to trace (inventory-log.ts).
		const inventory = sync.inventory;
		if (inventory) {
			yield* database
				.run((db) =>
					logInventoryChange(db, {
						after: inventory,
						at: new Date(now),
						before: existing?.inventory ?? null,
						sequence: sync.sequence,
						serverId: sync.serverId,
						steamId: sync.steamId,
					})
				)
				.pipe(
					softly("Renown could not log an inventory change", () => undefined),
					timed(times, "inventoryLog")
				);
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
		const addStatTotals = database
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
				Effect.orElseSucceed(() => undefined),
				timed(times, "statTotals")
			);

		// The level boards rank the merc's one level, from the XP of every
		// server and the site (#133). A game server still counting last season
		// leaves this season's board alone.
		const rankLevel = Effect.gen(function* () {
			const total = yield* database
				.run((db) =>
					latestServerProgress(db, sync.steamId, currentSeasonNumber)
				)
				.pipe(timed(times, "allServers"));
			const global = { mapId: "global", mode: "global" };
			if (seasonNumber === currentSeasonNumber) {
				const xp = nonNegativeNumber(total?.xp?.season);
				yield* rank(
					{ ...global, scope: "season" },
					"level",
					getCasualProgression(xp).level,
					{ seasonNumber, xp }
				).pipe(timed(times, "boards"));
			}
			const careerXp = nonNegativeNumber(total?.xp?.career);
			yield* rank(
				{ ...global, scope: "career" },
				"level",
				getCasualProgression(careerXp).level,
				{ xp: careerXp }
			).pipe(timed(times, "boards"));
			return total;
		});
		const [total] = yield* Effect.all([rankLevel, addStatTotals], {
			concurrency: "unbounded",
		});

		yield* recordMercKit(sync, syncedAt, now).pipe(timed(times, "kit"));

		yield* recordRun(sync, displayName, syncedAt, false).pipe(
			timed(times, "run")
		);
		return {
			earlier: existing as EarlierReport | null,
			previousStats,
			total,
		};
	}).pipe(orUnavailable("Could not persist sync payload"));
}
