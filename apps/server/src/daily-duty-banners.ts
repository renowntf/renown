import type { Db } from "mongodb";

import {
	DAILY_DUTY,
	type DutyRefusal,
	SQUAD_BANNERS,
	type StoredDailyDuty,
} from "./daily-duty-model";
import { insertOnce } from "./lib/mongo-once";

// Squad Banners from the daily duty star days (daily-duty-store.ts): planted
// on the site, then raised over the merc's next mission by a game server sync.

/**
 * Plants a Squad Banner: one leaves the merc's pocket and waits for their
 * next mission on any Renown server. One planted at a time.
 */
export async function plantSquadBanner(
	db: Db,
	steamId: string,
	now: Date
): Promise<DutyRefusal | null> {
	const duties = db.collection<StoredDailyDuty>(DAILY_DUTY);
	const planted = await duties.updateOne(
		{ _id: steamId, bannerArmed: { $ne: true }, banners: { $gt: 0 } },
		{ $inc: { banners: -1 }, $set: { bannerArmed: true, updatedAt: now } }
	);
	if (planted.modifiedCount === 1) {
		return null;
	}
	const stored = await duties.findOne({ _id: steamId });
	return stored?.bannerArmed === true
		? {
				error: "A banner is already planted for your next mission",
				status: 409,
			}
		: { error: "No Squad Banner to plant", status: 409 };
}

/**
 * Hands the merc's planted banner to the mission this sync reports, once.
 * Only one banner flies per mission: when a squadmate's is up already, this
 * one stays planted for the merc's next mission.
 */
export async function raiseSquadBanner(
	db: Db,
	merc: { runId: string; serverId: string; steamId: string },
	now: Date
): Promise<boolean> {
	const banners = db.collection<{
		_id: string;
		at: Date;
		steamId: string;
	}>(SQUAD_BANNERS);
	const key = `${merc.serverId}:${merc.runId}`;
	const raised = await insertOnce(banners, key, {
		at: now,
		steamId: merc.steamId,
	});
	if (!raised) {
		return false;
	}
	const taken = await db
		.collection<StoredDailyDuty>(DAILY_DUTY)
		.updateOne(
			{ _id: merc.steamId, bannerArmed: true },
			{ $set: { bannerArmed: false, updatedAt: now } }
		);
	if (taken.modifiedCount === 1) {
		return true;
	}
	// Another sync took it first: this mission flies no banner from this one.
	await banners.deleteOne({ _id: key, steamId: merc.steamId });
	return false;
}
