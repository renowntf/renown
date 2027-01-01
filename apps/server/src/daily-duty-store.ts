import {
	DEFAULT_TUNABLES,
	type DailyDuty,
	type TunableValues,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import {
	offerSquadBanner,
	raiseSquadBanner,
	type SquadBannerReport,
	spendRaisedBanner,
} from "./daily-duty-banners";
import {
	BOOST_HOURS_MAX,
	DAILY_DUTY,
	type DutySyncNews,
	dutyAnswer,
	emptyDuty,
	HOUR,
	runningBoostEnd,
	SQUAD_BANNERS,
	type StoredDailyDuty,
	validDate,
} from "./daily-duty-model";
import { payOwedPunch, punchDailyDuty } from "./daily-duty-punch";
import { insertOnce } from "./lib/mongo-once";
import { whole } from "./lib/stored-values";
import { Database } from "./services/database";

// Daily duty: the Mann Co. punch card in the live game (rules in game-data
// daily-duty.ts, shared with the site). The waitlist drive (recruit-drive.ts)
// used the same card before opening day; this one runs after it.
//
// - `renown_daily_duty` keeps one document per merc, keyed by Steam id: the
//   last UTC day punched, the streak, the best, the total, and what the star
//   days put in the merc's pocket (Late Slips, Contract Rerolls, Squad
//   Banners, double XP hours waiting for the next mission).
// - A punch comes from the site (POST /api/renown/daily-duty) or from a game
//   server: a sync that reports a cleared wave punches the day by itself.
// - The day's XP is a grant in `renown_xp_grants`, so it counts in the merc's
//   level at once, the same way as cake (site-xp.ts). Bars, the title and the
//   nameplate go to `renown_reward_grants`, keyed so each is given once.
// - A missed day spends a Late Slip when the merc holds one, so the streak
//   lives on; with none it starts over. The best streak is never lost.
// - Two punches at once count once: the write only goes through while the
//   stored last day is still the one the request read.
// - A punch whose pay failed keeps its day in `unpaidDay`. The next punch or
//   the next read of the card pays it (payOwedPunch), once.
//
// Everything is earned, never sold, and nothing touches combat.
//
// The card and its pure rules are in daily-duty-model.ts, the punch and its
// pay in daily-duty-punch.ts, and Squad Banners in daily-duty-banners.ts.

export { plantSquadBanner } from "./daily-duty-banners";
export {
	DAILY_DUTY,
	type DutyPunch,
	type DutyRefusal,
	type DutySyncNews,
	dutyAnswer,
	dutyAsOf,
	dutyStarOf,
	SQUAD_BANNERS,
	type StoredDailyDuty,
} from "./daily-duty-model";
export { punchDailyDuty } from "./daily-duty-punch";

export async function readDailyDuty(
	db: Db,
	steamId: string,
	now: Date,
	values: TunableValues = DEFAULT_TUNABLES
): Promise<DailyDuty> {
	const stored = await db
		.collection<StoredDailyDuty>(DAILY_DUTY)
		.findOne({ _id: steamId });
	// The card shows also when the pay fails again: the next read tries it.
	await payOwedPunch(db, stored, now, values).catch(() => null);
	return dutyAnswer(stored, now, values);
}

/** Whether the merc's pocket takes `amount` more Contract Rerolls. */
export async function hasRerollRoom(
	db: Db,
	steamId: string,
	amount: number,
	values: TunableValues = DEFAULT_TUNABLES
): Promise<boolean> {
	const stored = await db
		.collection<StoredDailyDuty>(DAILY_DUTY)
		.findOne({ _id: steamId });
	return whole(stored?.rerolls) + amount <= values.dailyDuty.maxRerolls;
}

/**
 * Puts Contract Rerolls in the merc's pocket, the one the star days fill (the
 * season pass pays them too), once per `key`: the key is kept in the write
 * that adds them. True when they are in, now or before. False, and none added,
 * when they do not all fit.
 */
export async function addDutyRerolls(
	db: Db,
	steamId: string,
	key: string,
	amount: number,
	now: Date,
	values: TunableValues = DEFAULT_TUNABLES
): Promise<boolean> {
	const duties = db.collection<StoredDailyDuty>(DAILY_DUTY);
	const { _id, ...empty } = emptyDuty(steamId, now);
	await insertOnce(duties, steamId, empty);
	const added = await duties.updateOne(
		{
			_id: steamId,
			rerolls: { $lte: values.dailyDuty.maxRerolls - amount },
			rerollsPaid: { $ne: key },
		},
		{
			$addToSet: { rerollsPaid: key },
			$inc: { rerolls: amount },
			$set: { updatedAt: now },
		}
	);
	return (
		added.modifiedCount === 1 ||
		Boolean(await duties.findOne({ _id: steamId, rerollsPaid: key }))
	);
}

/**
 * The daily duty part of a sync answer. A sync that reports a cleared wave
 * punches the day; a sync with a mission starts the double XP the star days
 * left waiting.
 */
export async function dutySyncNews(
	db: Db,
	merc: {
		/** What the game server says about Squad Banners, if it does. */
		banner?: SquadBannerReport | null;
		clearedWave: boolean;
		/** The mission this sync reports, when it reports one. */
		run: { runId: string; serverId: string } | null;
		serverId: string;
		steamId: string;
	},
	now: Date,
	values: TunableValues = DEFAULT_TUNABLES
): Promise<DutySyncNews> {
	// Also from a sync that holds: that banner flew.
	if (merc.banner?.raisedIn) {
		await spendRaisedBanner(
			db,
			{
				runId: merc.banner.raisedIn,
				serverId: merc.serverId,
				steamId: merc.steamId,
			},
			now
		);
	}
	const punch = merc.clearedWave
		? await punchDailyDuty(db, merc.steamId, "game", now, values)
		: null;
	const duties = db.collection<StoredDailyDuty>(DAILY_DUTY);
	let stored = await duties.findOne({ _id: merc.steamId });
	let banner = false;
	if (stored?.bannerArmed === true && merc.run) {
		const mission = { ...merc.run, steamId: merc.steamId };
		banner = merc.banner
			? merc.banner.ready && (await offerSquadBanner(db, mission))
			: await raiseSquadBanner(db, mission, now);
	}
	const pending = whole(stored?.pendingBoostHours);
	if (stored && merc.run && pending > 0) {
		const running = validDate(stored.boostUntil);
		const from = Math.max(running?.getTime() ?? 0, now.getTime());
		const until = new Date(
			Math.min(from + pending * HOUR, now.getTime() + BOOST_HOURS_MAX * HOUR)
		);
		// Only the sync that still sees the hours waiting starts them.
		const started = await duties.findOneAndUpdate(
			{ _id: merc.steamId, pendingBoostHours: stored.pendingBoostHours },
			{ $set: { boostUntil: until, pendingBoostHours: 0, updatedAt: now } },
			{ returnDocument: "after" }
		);
		stored = started ?? (await duties.findOne({ _id: merc.steamId }));
	}
	const boost = runningBoostEnd(stored?.boostUntil, now);
	return {
		banner,
		boostUntil: boost ? Math.floor(boost.getTime() / 1000) : 0,
		punched: punch
			? { day: punch.day, reward: punch.reward?.reward ?? null }
			: null,
	};
}

/** Indexes for the daily duty, created in the background at start. */
export const ensureDailyDutyIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run(async (db) => {
			await db.collection(DAILY_DUTY).createIndex({ lastDay: 1 });
			// Planted banners only matter while their mission runs.
			return db
				.collection(SQUAD_BANNERS)
				.createIndex({ at: 1 }, { expireAfterSeconds: 7 * 86_400 });
		})
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the daily duty indexes")
			),
			Effect.orElseSucceed(() => "")
		);
});
