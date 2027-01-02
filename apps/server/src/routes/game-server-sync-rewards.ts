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
	achievementReading,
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
import { type MasteryStrikeNews, strikeMasteryRanks } from "../mastery-store";
import {
	type PayoutHand,
	type PayoutStep,
	payoutTaker,
	type SyncPayouts,
} from "../payout-delivery";
import { playIsOpen } from "../play-gate";
import { seasonOverXpOf } from "../progress-reads";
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
import { strikeTokenGrants } from "../token-grants";
import type { TokenGrantNews } from "../token-grants-model";
import { serviceStandingWith } from "../tunables-store";
import { type SyncContext, syncStep } from "./game-server-shared";

// What a sync earns the merc: coins, ranks, levels, milestones, contract XP,
// daily orders, rotation clears, the recruitment drive, service badges and the
// tokens they picked on the site. Each is handed to one game server once, and
// that server tells the merc and pays it (payout-delivery.ts). A failure in
// one never costs the merc the sync, and the next sync does that step again.
//
// Steps that need nothing from each other run side by side: one after another,
// their waits for the database added up to most of a report's time (#322).

/** The rewards one sync struck, in the order the API struck them. `hand` says
 *  whether it hands them out, and with which delivery. */
export function strikeSyncRewards(context: SyncContext, hand: PayoutHand) {
	const { config, now, previousStats, seasonNumber, sync, total, values } =
		context;
	const taker = (step: PayoutStep) => payoutTaker(sync, hand, step);
	const step = syncStep(context);
	return Effect.gen(function* () {
		const database = yield* Database;

		const strikeAchievements = database
			.run((db) =>
				strikeAchievementCoins(
					db,
					taker("achievements"),
					achievementReading(config, new Date(now)),
					new Date(now)
				)
			)
			.pipe(
				step(
					"achievements",
					"Renown could not strike achievement coins",
					(): AchievementStrike[] => []
				)
			);

		// Class mastery ranks this merc's contracts now earn, one per class in
		// order: the game server pays the XP and announces the rank. `held`
		// tells it which ranks are behind the merc already.
		const strikeMastery = database
			.run((db) =>
				strikeMasteryRanks(db, taker("mastery"), new Date(now), values)
			)
			.pipe(
				step(
					"mastery",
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
		const keepLevels = classXp
			? database
					.run((db) =>
						syncLevels(
							db,
							{
								careerXp: sync.xp.career,
								classSeconds: sync.classSeconds ?? {},
								classXp,
								hold: hand.hold,
								seasonNumber,
								// Stars only count from season level 100.
								seasonOvertimeXp:
									sync.xp.seasonLevel >= 100 ? (sync.seasonOvertimeXp ?? 0) : 0,
								serverId: sync.serverId,
								steamId: sync.steamId,
								totalCareerXp: nonNegativeNumber(total?.xp?.career),
								totalSeasonOverXp: seasonOverXpOf(total, seasonNumber),
							},
							new Date(now),
							values
						)
					)
					.pipe(step("levels", "Renown could not keep levels", noLevels))
			: Effect.sync(noLevels);

		// Collector level milestones this merc's Book now reaches.
		const strikeCollector = database
			.run((db) =>
				strikeCollectorMilestones(
					db,
					taker("collector"),
					achievementContractRules(config),
					new Date(now),
					values
				)
			)
			.pipe(
				step(
					"collector",
					"Renown could not keep Collector milestones",
					(): CollectorStrike[] => []
				)
			);

		// What contracts and clears pay. These stay in order: each takes the
		// room in the answer that the ones before it left.
		const payContracts = Effect.gen(function* () {
			// The XP of contracts this sync reports complete, paid once per merc
			// and contract period.
			const contractXp = yield* database
				.run((db) =>
					strikeContractPayouts(
						db,
						taker("contracts"),
						sync.contracts,
						payableContracts(
							withTunedBounties(
								withGameServerContracts(config.contracts),
								values
							)
						),
						new Date(now),
						// With no season reset of contracts, a season contract pays
						// once, in one period for every season.
						values.seasons.resetContracts ? seasonNumber : 0
					)
				)
				.pipe(
					step(
						"contracts",
						"Renown could not pay contract XP",
						(): ContractPayout[] => []
					)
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
						taker("rotation"),
						new Date(now)
					)
				)
				.pipe(
					step(
						"rotation",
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
								runId: wonRun.runId,
								serverId: sync.serverId,
								steamId: sync.steamId,
							},
							(at) => getPlaylistStates(at, config),
							new Date(now)
						);
					}
					return await announceRotationClears(
						db,
						taker("rotationClears"),
						CONTRACT_PAYOUT_NEWS_MAX -
							contractXp.length -
							(rotation?.payouts.length ?? 0),
						new Date(now)
					);
				})
				.pipe(
					step(
						"rotationClears",
						"Renown could not pay a rotation clear",
						(): RotationClearPayout[] => []
					)
				);

			// Class clears (class-clears.ts): each wave and mission pays once more
			// for each class the merc clears it as. A run's clears go out as one
			// payout, so they take one slot and one line of chat. A run marked
			// invalid strikes none.
			const classRun = sync.run;
			const classPayout = yield* database
				.run(async (db) => {
					if (classRun && !classRun.invalid) {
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
						taker("classClears"),
						CONTRACT_PAYOUT_NEWS_MAX -
							contractXp.length -
							(rotation?.payouts.length ?? 0) -
							clearPayouts.length,
						new Date(now)
					);
				})
				.pipe(
					step(
						"classClears",
						"Renown could not pay class clears",
						(): ClassClearPayout | null => null
					)
				);
			return { classPayout, clearPayouts, contractXp, rotation };
		});

		// The XP of the merc's recruitment drive, which counts on the site
		// already: the first game server they sync from adds it to its count.
		const payRecruitDrive = playIsOpen()
			? database
					.run((db) =>
						strikeRecruitPayout(db, taker("recruitDrive"), now, values)
					)
					.pipe(
						step(
							"recruitDrive",
							"Renown could not pay a recruitment drive",
							(): RecruitPayout | null => null
						)
					)
			: Effect.succeed<RecruitPayout | null>(null);

		// Years of Service: the club badges (One-Year Club, Two-Year Club...)
		// earned since the last sync.
		const strikeService = database
			.run(async (db) => {
				const standing = serviceStandingWith(
					await readServiceStanding(
						db,
						{ steamId: sync.steamId },
						new Date(now)
					),
					values
				);
				return strikeServiceBadges(
					db,
					taker("serviceBadges"),
					standing.badges,
					new Date(now)
				);
			})
			.pipe(
				step(
					"serviceBadges",
					"Renown could not keep service badges",
					(): ServiceBadgeNews[] => []
				)
			);

		// A Freelance token the merc picked on the site, for a plugin that can
		// add it to theirs. Until then the site counts it (site-tokens.ts).
		const handOutTokens = hand.tokens
			? database
					.run((db) =>
						strikeTokenGrants(db, taker("tokenGrants"), new Date(now))
					)
					.pipe(
						step(
							"tokenGrants",
							"Renown could not hand out a picked token",
							(): TokenGrantNews[] => []
						)
					)
			: Effect.succeed<TokenGrantNews[]>([]);

		// Levels are kept after the coins are struck: a class coin comes with
		// the sync after the one that reached its goal (achievement-store.ts).
		const [
			[achievements, levels],
			[{ held: masteryHeld, strikes: mastery }, serviceBadges],
			collector,
			{ classPayout, clearPayouts, contractXp, rotation },
			[recruitDrive, tokenGrants],
		] = yield* Effect.all(
			[
				Effect.all([strikeAchievements, keepLevels]),
				Effect.all([strikeMastery, strikeService]),
				strikeCollector,
				payContracts,
				Effect.all([payRecruitDrive, handOutTokens]),
			],
			{ concurrency: "unbounded" }
		);

		const payouts: SyncPayouts = {
			achievements,
			collector,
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
			recruitDrive,
			serviceBadges,
			tokenGrants,
		};
		return {
			// The contracts this sync completed, for community goals: the
			// game's own, daily orders and weekly operations. The weekly star is
			// a reward for them, not one more.
			contractsCompleted:
				contractXp.length +
				(rotation?.payouts.filter((payout) => payout.kind !== "star").length ??
					0),
			masteryHeld,
			payouts,
			rotation,
		};
	});
}
