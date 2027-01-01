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

/** What a game server says about Squad Banners, in the headers of a sync. */
export interface SquadBannerReport {
	/** The run this merc's own banner was raised in, until the next banner. */
	raisedIn: string | null;
	/** A mission runs there and no banner flies over it yet. */
	ready: boolean;
}

const RUN_ID = /^[a-z0-9_-]{1,64}$/;

/**
 * Reads the banner headers. Null for a plugin that does not send them: it
 * loses a banner whose answer is lost (raiseSquadBanner).
 */
export function squadBannerReport(
	state: string | undefined,
	raisedIn: string | undefined
): SquadBannerReport | null {
	if (state === undefined) {
		return null;
	}
	return {
		raisedIn: raisedIn && RUN_ID.test(raisedIn) ? raisedIn : null,
		ready: state === "ready",
	};
}

interface StoredSquadBanner {
	_id: string;
	at: Date;
	steamId: string;
}

/** One merc's banner in one mission, for plugins that say what they raised. */
function flownKey(merc: {
	runId: string;
	serverId: string;
	steamId: string;
}): string {
	return `${merc.serverId}:${merc.runId}:${merc.steamId}`;
}

/**
 * Spends the planted banner a game server says it has raised. The plugin
 * says so in every sync of the merc, and it counts once.
 */
export async function spendRaisedBanner(
	db: Db,
	merc: { runId: string; serverId: string; steamId: string },
	now: Date
): Promise<void> {
	const banners = db.collection<StoredSquadBanner>(SQUAD_BANNERS);
	const key = flownKey(merc);
	if (await banners.findOne({ _id: key })) {
		return;
	}
	// The card names the banner it spent in the same write. So when the row
	// below is not written, the next sync does not take a newly planted one.
	await db
		.collection<StoredDailyDuty>(DAILY_DUTY)
		.updateOne(
			{ _id: merc.steamId, bannerArmed: true, bannerFlew: { $ne: key } },
			{ $set: { bannerArmed: false, bannerFlew: key, updatedAt: now } }
		);
	await insertOnce(banners, key, { at: now, steamId: merc.steamId });
}

/**
 * Whether the merc's planted banner can fly in this mission. It stays planted
 * until the game server says it is up (spendRaisedBanner), so a lost answer
 * is given again and a banner that did not go up waits for the next mission.
 */
export async function offerSquadBanner(
	db: Db,
	merc: { runId: string; serverId: string; steamId: string }
): Promise<boolean> {
	const flown = await db
		.collection<StoredSquadBanner>(SQUAD_BANNERS)
		.findOne({ _id: flownKey(merc) });
	return !flown;
}

/**
 * Hands the merc's planted banner to the mission this sync reports, once,
 * for a plugin that does not say what it raised (squadBannerReport). Only one
 * banner flies per mission: when a squadmate's is up already, this one stays
 * planted for the merc's next mission.
 */
export async function raiseSquadBanner(
	db: Db,
	merc: { runId: string; serverId: string; steamId: string },
	now: Date
): Promise<boolean> {
	const banners = db.collection<StoredSquadBanner>(SQUAD_BANNERS);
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
