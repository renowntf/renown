import {
	type AchievementStrike,
	type CollectorStrike,
	getPlaylistStates,
	withGameServerContracts,
	withTunedBounties,
} from "@renown/game-data";
import { Effect } from "effect";

import {
	achievementContractRules,
	strikeAchievementCoins,
} from "../achievement-store";
import {
	announceClassClears,
	type ClassClearPayout,
	strikeClassClears,
} from "../class-clear-store";
import { strikeCollectorMilestones } from "../collector-store";
import {
	CONTRACT_PAYOUT_NEWS_MAX,
	type ContractPayout,
	payableContracts,
	strikeContractPayouts,
} from "../contract-payout-store";
import {
	countRotationSync,
	type RotationSyncNews,
} from "../contract-rotation-store";
import { nonNegativeNumber } from "../domain";
import { type LevelNews, syncLevels } from "../levels-store";
import { softly } from "../lib/or-default";
import { type MasteryStrikeNews, strikeMasteryRanks } from "../mastery-store";
import { playIsOpen } from "../play-gate";
import { type RecruitPayout, strikeRecruitPayout } from "../recruit-drive";
import { mercCompletedRun } from "../renown-sync-schema";
import {
	announceRotationClears,
	type RotationClearPayout,
	strikeRotationClear,
} from "../rotation-clear-store";
import {
	readServiceStanding,
	type ServiceBadgeNews,
	strikeServiceBadges,
} from "../service-store";
import { Database } from "../services/database";
import { serviceStandingWith } from "../tunables-store";
import type { SyncContext } from "./game-server-shared";

// What a sync earns the merc: coins, ranks, levels, milestones, contract XP,
// daily orders, rotation clears, the recruitment drive and service badges.
// Each is handed to one game server once, and that server tells the merc
// and pays its XP. A failure in one never costs the merc the sync.

/** The rewards one sync struck, in the order the API struck them. */
export function strikeSyncRewards(context: SyncContext) {
	const { config, now, previousStats, seasonNumber, sync, total, values } =
		context;
	const merc = { serverId: sync.serverId, steamId: sync.steamId };
	return Effect.gen(function* () {
		const database = yield* Database;

		const achievements = yield* database
			.run((db) =>
				strikeAchievementCoins(
					db,
					merc,
					achievementContractRules(config),
					new Date(now),
					values
				)
			)
			.pipe(
				softly(
					"Renown could not strike achievement coins",
					(): AchievementStrike[] => []
				)
			);

		// Class mastery ranks this merc's contracts now earn, one per class in
		// order: the game server pays the XP and announces the rank. `held`
		// tells it which ranks are behind the merc already.
		const { held: masteryHeld, strikes: mastery } = yield* database
			.run((db) => strikeMasteryRanks(db, merc, new Date(now), values))
			.pipe(
				softly(
					"Renown could not strike class mastery ranks",
					(): MasteryStrikeNews => ({ held: [], strikes: [] })
				)
			);

		// Levels: class XP and seconds, prestige and season stars kept per
		// server, and the milestones they now reach; the API pays the bars and
		// the game server announces (levels-store.ts). Only a plugin that
		// reports class XP: an older one keeps and pays nothing here.
		const noLevels = (): LevelNews[] => [];
		const classXp = sync.classXp;
		const levels = classXp
			? yield* database
					.run((db) =>
						syncLevels(
							db,
							{
								careerXp: sync.xp.career,
								classSeconds: sync.classSeconds ?? {},
								classXp,
								seasonNumber,
								// Stars only count from season level 100.
								seasonOvertimeXp:
									sync.xp.seasonLevel >= 100 ? (sync.seasonOvertimeXp ?? 0) : 0,
								serverId: sync.serverId,
								steamId: sync.steamId,
								totalCareerXp: nonNegativeNumber(total?.xp?.career),
							},
							new Date(now),
							values
						)
					)
					.pipe(softly("Renown could not keep levels", noLevels))
			: noLevels();

		// Collector level milestones this merc's Book now reaches.
		const collector = yield* database
			.run((db) =>
				strikeCollectorMilestones(
					db,
					merc,
					achievementContractRules(config),
					new Date(now),
					values
				)
			)
			.pipe(
				softly(
					"Renown could not keep Collector milestones",
					(): CollectorStrike[] => []
				)
			);

		// The XP of contracts this sync reports complete, paid once per merc
		// and contract period.
		const contractXp = yield* database
			.run((db) =>
				strikeContractPayouts(
					db,
					merc,
					sync.contracts,
					payableContracts(
						withTunedBounties(withGameServerContracts(config.contracts), values)
					),
					new Date(now),
					// With no season reset of contracts, a season contract pays
					// once, in one period for every season.
					values.seasons.resetContracts ? seasonNumber : 0
				)
			)
			.pipe(
				softly("Renown could not pay contract XP", (): ContractPayout[] => [])
			);

		// Daily orders and weekly operations: what the merc's stats grew by
		// since this server's last counted sync moves them on. What that
		// finishes is paid with the contract XP above, and the board goes back
		// for the !renown menu.
		const rotation = yield* database
			.run((db) =>
				countRotationSync(
					db,
					{
						map: sync.map,
						missionId: sync.run?.missionId || null,
						sequence: sync.sequence,
						serverId: sync.serverId,
						stats: sync.stats,
						steamId: sync.steamId,
					},
					previousStats,
					CONTRACT_PAYOUT_NEWS_MAX - contractXp.length,
					new Date(now)
				)
			)
			.pipe(
				softly(
					"Renown could not count daily orders",
					(): RotationSyncNews | null => null
				)
			);

		// Rotation clears (rotation-clears.ts): a won run pays the mission's
		// clear XP once per round, so a mission back in rotation pays again. A
		// clear that finds no room in this answer goes with the merc's next
		// sync.
		const wonRun = sync.run;
		const clearPayouts = yield* database
			.run(async (db) => {
				if (wonRun && mercCompletedRun(wonRun)) {
					await strikeRotationClear(
						db,
						{
							missionId: wonRun.missionId,
							playlistId: sync.playlistId,
							steamId: sync.steamId,
						},
						getPlaylistStates(new Date(now), config),
						new Date(now)
					);
				}
				return await announceRotationClears(
					db,
					merc,
					CONTRACT_PAYOUT_NEWS_MAX -
						contractXp.length -
						(rotation?.payouts.length ?? 0),
					new Date(now)
				);
			})
			.pipe(
				softly(
					"Renown could not pay a rotation clear",
					(): RotationClearPayout[] => []
				)
			);

		// Class clears (class-clears.ts): each wave and mission pays once more
		// for each class the merc clears it as. A run's clears go out as one
		// payout, so they take one slot and one line of chat.
		const classRun = sync.run;
		const classPayout = yield* database
			.run(async (db) => {
				if (classRun) {
					await strikeClassClears(
						db,
						sync.steamId,
						sync.playlistId,
						{
							classId: classRun.classId,
							completed: mercCompletedRun(classRun),
							missionId: classRun.missionId,
							waveClasses: classRun.waveClasses,
							wavesCompleted: classRun.wavesCompleted,
						},
						new Date(now)
					);
				}
				return await announceClassClears(
					db,
					merc,
					CONTRACT_PAYOUT_NEWS_MAX -
						contractXp.length -
						(rotation?.payouts.length ?? 0) -
						clearPayouts.length,
					new Date(now)
				);
			})
			.pipe(
				softly(
					"Renown could not pay class clears",
					(): ClassClearPayout | null => null
				)
			);

		// The XP of the merc's recruitment drive, which counts on the site
		// already: the first game server they sync from adds it to its count.
		const recruitDrive = playIsOpen()
			? yield* database
					.run((db) => strikeRecruitPayout(db, merc, now, values))
					.pipe(
						softly(
							"Renown could not pay a recruitment drive",
							(): RecruitPayout | null => null
						)
					)
			: null;

		// Years of Service: the club badges (One-Year Club, Two-Year Club...)
		// earned since the last sync.
		const serviceBadges = yield* database
			.run(async (db) => {
				const standing = serviceStandingWith(
					await readServiceStanding(
						db,
						{ steamId: sync.steamId },
						new Date(now)
					),
					values
				);
				return strikeServiceBadges(db, merc, standing.badges, new Date(now));
			})
			.pipe(
				softly(
					"Renown could not keep service badges",
					(): ServiceBadgeNews[] => []
				)
			);

		return {
			achievements,
			collector,
			/** Only the contracts this sync completed, for community goals. */
			contractsCompleted: contractXp.length,
			// The contract XP, daily orders, rotation and class clears paid in
			// this answer.
			contractXp: [
				...contractXp,
				...(rotation?.payouts ?? []),
				...clearPayouts,
				...(classPayout ? [classPayout] : []),
			],
			levels,
			mastery,
			masteryHeld,
			recruitDrive,
			rotation,
			serviceBadges,
		};
	});
}
