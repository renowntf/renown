import {
	effectiveTunables,
	pluginTunables,
	withGameServerContracts,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import { recordSyncChanges } from "../account-history/sync-changes";
import { cosmeticsSyncNews } from "../cosmetics-store";
import { squadBannerReport } from "../daily-duty-banners";
import { serverContractDefinition } from "../domain";
import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireGameServer,
	requireJson,
	route,
} from "../http";
import { softly } from "../lib/or-default";
import { type StepTimes, slowestSteps, timed } from "../lib/step-times";
import { wearMasteryReward } from "../mastery-reward";
import { syncNotificationNews } from "../notification-producers";
import {
	EMPTY_HAND,
	noPayouts,
	openPayouts,
	payoutReport,
	type SentPayouts,
	sendPayouts,
} from "../payout-delivery";
import {
	renownSyncPayloadSchema,
	validateRenownSyncSemantics,
} from "../renown-sync-schema";
import { Database } from "../services/database";
import { syncCheckContracts } from "../smissmas-store";
import { readRenownConfig } from "../store";
import { seasonInForce } from "../tunables-store";
import { refuseWorkshopReport } from "../workshop-run-guard";
import { settleXpGrants, xpGrantReport } from "../xp-grant-delivery";
import { noXpShare, readServerShare, type ServerShare } from "../xp-share";
import {
	CLOCK_SKEW_MS,
	type SyncContext,
	syncStep,
} from "./game-server-shared";
import { syncCalendarNews } from "./game-server-sync-news";
import { recordSyncProgress } from "./game-server-sync-progress";
import { strikeSyncRewards } from "./game-server-sync-rewards";
import { bankSyncHeads } from "./heads";

/**
 * A merc's sync from a game server: their progress, run and contracts. The
 * answer carries everything the sync earned, for the game server to pay and
 * announce.
 */
export function registerServerSyncRoute(app: Hono<AppEnv>): void {
	app.post(
		"/api/renown/server-sync",
		route(
			Effect.fn("POST /api/renown/server-sync")(function* (c) {
				const gameServers = yield* requireGameServer(
					c,
					"Sync endpoint is not configured"
				);
				yield* requireJson(c, "Sync payload must be JSON");
				const sync = yield* decode(
					renownSyncPayloadSchema,
					yield* jsonBody(c),
					400,
					"Invalid sync payload"
				);
				if (!gameServers.isKnown(sync.serverId)) {
					return yield* refuse(403, "Unknown sync server");
				}
				yield* refuseWorkshopReport(
					sync.serverId,
					sync.run?.missionId,
					"Could not persist sync payload"
				);
				const config = yield* readRenownConfig;
				// Smissmas contracts stay known after the season, for a game
				// server that has not fetched the new list yet.
				const checkedAt = new Date(yield* Clock.currentTimeMillis);
				const configuredContractGoals = new Map<string, number>(
					syncCheckContracts(config, checkedAt).flatMap((contract) => {
						if (!contract.id) {
							return [];
						}
						return [[contract.id, serverContractDefinition(contract).target]];
					})
				);
				const semanticError = validateRenownSyncSemantics(
					sync,
					configuredContractGoals
				);
				if (semanticError) {
					return yield* refuse(400, semanticError);
				}
				const now = yield* Clock.currentTimeMillis;
				if (Math.abs(now - Date.parse(sync.syncedAt)) > CLOCK_SKEW_MS) {
					return yield* refuse(
						409,
						"Sync timestamp is outside the accepted window"
					);
				}

				// The season this sync's season XP and season contracts count in.
				// A plugin that sends none is taken to be in the season in force.
				const currentSeasonNumber = seasonInForce(config, new Date(now)).number;
				const seasonNumber = sync.seasonNumber ?? currentSeasonNumber;
				const database = yield* Database;
				const times: StepTimes = new Map();
				// The owed XP this plugin says it paid is in this report. That is
				// written down before the report is kept, or it counts twice in the
				// merc's level: when it cannot be, the plugin sends its next sync.
				const grantReport = xpGrantReport(
					c.req.header("X-Renown-Xp-Grants"),
					c.req.header("X-Renown-Payouts-Hold")
				);
				yield* database
					.run((db) => settleXpGrants(db, sync, grantReport, new Date(now)))
					.pipe(
						orUnavailable("Could not persist sync payload"),
						timed(times, "xpSettled")
					);
				const { earlier, previousStats, total } = yield* recordSyncProgress(
					sync,
					seasonNumber,
					currentSeasonNumber,
					now,
					times
				);
				const context: SyncContext = {
					config,
					missed: [],
					now,
					previousStats,
					seasonNumber,
					sync,
					times,
					total,
					values: effectiveTunables(config),
				};

				const step = syncStep(context);
				const report = payoutReport(
					c.req.header("X-Renown-Payouts"),
					c.req.header("X-Renown-Payouts-Hold"),
					c.req.header("X-Renown-Token-Grants")
				);
				// The XP from play and the tokens this sync brought, for the
				// merc's account history. Before the payouts below: they forget
				// what the plugin says it paid.
				yield* database
					.run((db) =>
						recordSyncChanges(
							db,
							sync,
							earlier,
							report?.paid ?? [],
							new Date(now)
						)
					)
					.pipe(
						softly(
							"Renown could not keep a sync's account history",
							() => undefined
						),
						timed(times, "history")
					);
				// Payouts stay on hand until the plugin answers for them: what it
				// has not paid goes out again, and only then something new.
				const hand = yield* database
					.run((db) => openPayouts(db, sync, report, new Date(now)))
					.pipe(
						step(
							"payouts",
							"Renown could not read a merc's payout deliveries",
							() => EMPTY_HAND
						)
					);
				const rewards = yield* strikeSyncRewards(context, hand);
				const { payoutId, payouts } = yield* database
					.run((db) => sendPayouts(db, hand, rewards.payouts, context.missed))
					.pipe(
						step(
							"payouts",
							"Renown could not keep a sync's payouts",
							(): SentPayouts => ({ payoutId: null, payouts: noPayouts() })
						)
					);
				// The Australium bars this sync earns: cleared waves, finished
				// contracts, a 5-star clear, every 10 season levels of all their
				// XP, banked extraction hauls (cosmetics-bars.ts), each once. A Master title
				// a mastery strike just gave is put on if no title is worn.
				const { barsEarned, masteryWorn } = yield* database
					.run(async (db) => {
						const news = await cosmeticsSyncNews(
							db,
							total?.seasonNumber === seasonNumber
								? { ...sync, xp: { ...sync.xp, ...total.xp } }
								: sync,
							withGameServerContracts(config.contracts),
							seasonNumber,
							new Date(now)
						);
						const worn = await wearMasteryReward(
							db,
							sync.steamId,
							rewards.payouts.mastery,
							news.granted,
							new Date(now)
						);
						return { barsEarned: news.barsEarned, masteryWorn: worn };
					})
					.pipe(
						step("bars", "Renown could not credit a sync's bars", () => ({
							barsEarned: 0,
							masteryWorn: null as string | null,
						}))
					);
				// What the merc's other game servers hold: the contract counts this
				// one goes on from and the XP for the level it shows (xp-share.ts).
				const share = yield* database
					.run((db) => readServerShare(db, sync, seasonNumber))
					.pipe(
						softly(
							"Renown could not share a merc's contract counts and XP",
							(): ServerShare => ({
								contracts: [],
								xp: noXpShare(seasonNumber),
							})
						),
						timed(times, "share")
					);
				// After the run's row is written above: the robot heads of a run
				// that ended, banked once (routes/heads.ts).
				const heads = yield* bankSyncHeads(sync).pipe(timed(times, "heads"));
				const { birthday, dailyDuty, honors, seasonPass, surges } =
					yield* syncCalendarNews(
						context,
						rewards.contractsCompleted,
						hand.hold,
						grantReport,
						squadBannerReport(
							c.req.header("X-Renown-Squad-Banner"),
							c.req.header("X-Renown-Squad-Banner-Raised")
						)
					);

				// The news above on the merc's bell on the site, and their unread
				// count for the plugin (notification-producers.ts). Payouts sent
				// again were on the bell the first time.
				const told = hand.resend ? rewards.payouts : payouts;
				const notifications = yield* syncNotificationNews(
					sync.steamId,
					{
						achievements: told.achievements,
						birthday,
						contractXp: told.contractXp,
						recruitDrive: told.recruitDrive,
						seasonNumber: currentSeasonNumber,
						seasonPass,
						serviceBadges: told.serviceBadges,
					},
					new Date(now)
				).pipe(timed(times, "notifications"));
				c.get("log")?.set?.({ steps: slowestSteps(times) });

				return c.json(
					{
						accepted: true,
						achievements: payouts.achievements,
						barsEarned,
						birthday,
						// This API takes a run's canteens by kind (canteens.inc);
						// an older one refuses a sync that has them.
						canteenKinds: true,
						// This API takes the class stats (game-data
						// class-stat-keys.ts). The plugin sends them only then: an
						// older API refuses a sync with a stat it does not know.
						classStats: true,
						collector: payouts.collector,
						// Counts from the merc's other servers to go on from.
						contractShare: share.contracts,
						contracts: sync.contracts.length,
						contractXp: payouts.contractXp,
						dailyDuty,
						// The robot heads banked: the plugin stops sending a sack
						// once it sees its run id here.
						heads,
						// Today's honour title and its XP percent (honors.inc).
						honors,
						// Level milestones to announce; the API pays their bars.
						levels: payouts.levels,
						mastery: payouts.mastery,
						// Every class mastery rank held, "pyro:3": the game server
						// counts a rank only once the ranks below it are held.
						masteryHeld: rewards.masteryHeld,
						// The Master title put on by this sync, or null.
						masteryWorn,
						notifications,
						// The id of the payouts below and above, sent until the
						// plugin says it paid them (payout-delivery.ts).
						...(payoutId ? { payoutId } : {}),
						recruitDrive: payouts.recruitDrive,
						// A step failed: the next sync does it again, better soon.
						retry: context.missed.length > 0,
						rotation: rewards.rotation?.board ?? null,
						seasonPass,
						serviceBadges: payouts.serviceBadges,
						// Surge bonus paid (in birthday.grants) and dropped, by event.
						surges,
						// Freelance tokens picked on the site, to add to the merc's.
						tokenGrants: payouts.tokenGrants,
						// Admin's game server rules (tunables.ts PluginTunables).
						tunables: pluginTunables(
							context.values,
							config.tunables,
							new Date(now)
						),
						// The merc's XP on their other game servers, to show one level.
						xpShare: share.xp,
					},
					202
				);
			})
		)
	);
}
