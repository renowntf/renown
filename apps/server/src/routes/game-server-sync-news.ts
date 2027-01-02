import { birthdayConfig } from "@renown/game-data";
import { Effect } from "effect";

import { type BirthdaySyncNews, birthdaySyncNews } from "../birthday-store";
import {
	settleCommunityGoalsSometimes,
	tallyCommunitySync,
} from "../community-goals-store";
import type { SquadBannerReport } from "../daily-duty-banners";
import { type DutySyncNews, dutySyncNews } from "../daily-duty-store";
import {
	honorDayLine,
	type HonorSyncNews,
	honorSyncNews,
	type StoredHonorDay,
	settleHonorsSometimes,
} from "../honors-store";
import { softly } from "../lib/or-default";
import { timed } from "../lib/step-times";
import { mercClearedAWave } from "../renown-sync-schema";
import {
	type SeasonPassSyncNews,
	seasonPassSyncNews,
} from "../season-pass-store";
import { Database } from "../services/database";
import { activeSeasonTheme, strikeSmissmasRewards } from "../smissmas-store";
import { type SurgeClaimNews, surgeSyncNews } from "../surge-claims";
import type { XpGrantReport } from "../xp-grant-delivery";
import { type SyncContext, syncStep } from "./game-server-shared";

// What a sync moves on in the calendar: the daily duty card, community
// goals, surges, birthdays, the season pass and Smissmas. Each runs after
// the rewards (game-server-sync-rewards.ts). The duty comes first, then goals
// and surges, then birthdays, so the XP the first three owe is paid with the
// birthday news of this answer. Smissmas and the honours need none of that
// and run beside it.
//
// The answer to a held sync (payout-delivery.ts) is paid by nobody. What
// would be lost with it waits for the merc's next sync: owed XP, a planted
// Squad Banner and the start of waiting double XP. What is only written down
// here still counts: the duty punch, the community tally, party gifts. A
// plugin that answers for owed XP (xp-grant-delivery.ts) gets it by its own
// ids, so for that XP only its own hold counts.

/**
 * The calendar news of one sync. `contractsCompleted` is how many contracts
 * this sync completed, which community goals count. `hold`: nobody pays from
 * this answer. `grantReport` is what the plugin says about owed XP, `banner`
 * what it says about Squad Banners.
 */
export function syncCalendarNews(
	context: SyncContext,
	contractsCompleted: number,
	hold: boolean,
	grantReport: XpGrantReport | null,
	banner: SquadBannerReport | null
) {
	const { config, now, previousStats, sync, times, values } = context;
	const step = syncStep(context);
	return Effect.gen(function* () {
		const database = yield* Database;

		const dutyToPass = Effect.gen(function* () {
			// Daily duty: a cleared wave punches today's card, and a mission starts
			// the double XP its star days left waiting.
			const dailyDuty = yield* database
				.run((db) =>
					dutySyncNews(
						db,
						{
							banner,
							// A wave this merc was there for from start to clear.
							clearedWave:
								sync.run !== undefined &&
								sync.run !== null &&
								mercClearedAWave(sync.run),
							run:
								sync.run && !hold
									? { runId: sync.run.runId, serverId: sync.serverId }
									: null,
							serverId: sync.serverId,
							steamId: sync.steamId,
						},
						new Date(now),
						values
					)
				)
				.pipe(
					step(
						"dailyDuty",
						"Renown could not keep the daily duty",
						(): DutySyncNews => ({
							banner: false,
							boostUntil: 0,
							punched: null,
						})
					)
				);

			// Community goals: what this sync adds to the community's tally (only
			// what is new since this server's last counted report), then any fight
			// that is over is settled.
			const countForGoals = database
				.run(async (db) => {
					await tallyCommunitySync(
						db,
						{
							contractsCompleted,
							dutyPunches: dailyDuty.punched ? 1 : 0,
							missionId: sync.run?.missionId ?? null,
							playedClass: sync.run?.classId ?? sync.playerClass ?? null,
							playlistId: sync.playlistId ?? null,
							sequence: sync.sequence,
							serverId: sync.serverId,
							stats: sync.stats,
							steamId: sync.steamId,
						},
						previousStats,
						new Date(now)
					);
					await settleCommunityGoalsSometimes(db, config, new Date(now));
				})
				.pipe(
					softly(
						"Renown could not count a sync for community goals",
						() => undefined
					),
					timed(times, "communityGoals")
				);

			// Double XP Rush and Overcharge Storm bonus: checked against the real
			// events and owed through the XP grant path (surge-claims.ts). The game
			// server keeps its totals while this is null.
			const settleSurges = surgeSyncNews(sync, new Date(now)).pipe(
				step(
					"surges",
					"Renown could not settle surge XP",
					(): SurgeClaimNews | null => null
				)
			);
			const [, surges] = yield* Effect.all([countForGoals, settleSurges], {
				concurrency: "unbounded",
			});

			// Birthdays: XP the API owes the merc (cake from friends), the birthday
			// boost, the birthday week and Team Fortress's party gifts, each paid
			// once by the game server that gets it here.
			const birthday = yield* database
				.run((db) =>
					birthdaySyncNews(
						db,
						{
							grantReport,
							hold,
							playedMission: sync.run !== undefined && sync.run !== null,
							serverId: sync.serverId,
							steamId: sync.steamId,
						},
						birthdayConfig(config),
						new Date(now)
					)
				)
				.pipe(
					step(
						"birthday",
						"Renown could not keep birthday news",
						(): BirthdaySyncNews => ({
							boostUntil: 0,
							grants: [],
							partyGifts: [],
							week: false,
						})
					)
				);

			// Season pass: when the merc's pass level went up, the game server says
			// in chat that a reward waits on renown.tf. Once per level.
			const seasonPass = yield* database
				.run((db) =>
					seasonPassSyncNews(db, sync.steamId, config, new Date(now))
				)
				.pipe(
					step(
						"seasonPass",
						"Renown could not keep season pass news",
						(): SeasonPassSyncNews | null => null
					)
				);
			return { birthday, dailyDuty, seasonPass, surges };
		});

		// Smissmas: the title, cosmetic, medal and stamp of each holiday
		// contract this sync reports complete, paid once (smissmas-store). The
		// plugin says it in chat when the contract completes.
		const payHolidays = database
			.run((db) =>
				strikeSmissmasRewards(
					db,
					sync.steamId,
					sync.contracts,
					activeSeasonTheme(config, new Date(now)).seasonId,
					new Date(now)
				)
			)
			.pipe(
				step(
					"smissmas",
					"Renown could not pay Smissmas rewards",
					(): string[] => []
				)
			);

		// Honours: yesterday's titles are named by the first sync after the day
		// is over (honors-store.ts); then the title this merc wears, with its
		// XP percent. Null when unknown: the game server's own copy runs out.
		const nameHonors = Effect.gen(function* () {
			const named = yield* database
				.run((db) => settleHonorsSometimes(db, values.honors, new Date(now)))
				.pipe(
					softly(
						"Renown could not name the daily honours",
						(): StoredHonorDay[] => []
					),
					timed(times, "honorsNamed")
				);
			for (const day of named) {
				yield* Effect.logInfo(honorDayLine(day));
			}
			return yield* database
				.run((db) =>
					honorSyncNews(db, sync.steamId, values.honors, new Date(now))
				)
				.pipe(
					softly(
						"Renown could not read a merc's honours",
						(): HonorSyncNews | null => null
					),
					timed(times, "honors")
				);
		});

		const [news, honors] = yield* Effect.all(
			[dutyToPass, nameHonors, payHolidays],
			{ concurrency: "unbounded" }
		);
		return { ...news, honors };
	});
}
