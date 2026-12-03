import {
	type ServiceBadge,
	type ServiceStanding,
	type ServiceSource,
	serviceStanding,
	serviceStart,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { announceOnce, insertOnce } from "./lib/mongo-once";
import { Database } from "./services/database";

// Years of Service: club badges for how long a merc has served, like Steam's
// Years of Service badge. The rules are in `@renown/game-data`
// (service-years.ts). A merc's first day is the earliest of:
// - the first time a game server reported them (`renown_server_progress`,
//   `firstSeenAt`, or `syncedAt` on rows older than that field),
// - their first run (`renown_run_sessions`),
// - the day they enlisted (`renown_enlistments`).
//
// `renown_service_badges` keeps one document per merc and year, keyed
// steamId:years, struck on the first sync on or after the anniversary. The
// game server that gets a badge in its sync answer pays its XP and announces
// it; no later sync gets it again.

export const SERVICE_BADGES = "renown_service_badges";

/** Most badges one sync answer carries; a long-serving merc gets the rest next time. */
export const SERVICE_BADGE_NEWS_MAX = 8;

export interface StoredServiceBadge {
	_id: string;
	announcedAt: Date | null;
	announcedBy: string | null;
	earnedOn: string;
	steamId: string;
	struckAt: Date;
	xp: number;
	years: number;
}

/** A club badge as a sync answer hands it to a game server. */
export interface ServiceBadgeNews {
	id: string;
	name: string;
	xp: number;
	years: number;
}

function validDate(value: unknown): Date | null {
	return value instanceof Date && !Number.isNaN(value.getTime()) ? value : null;
}

/** The candidates for a merc's first day, from everything Renown keeps. */
async function serviceCandidates(
	db: Db,
	merc: { accountId?: string | null; steamId: string | null }
): Promise<{ at: Date | null; source: ServiceSource }[]> {
	const candidates: { at: Date | null; source: ServiceSource }[] = [];
	const { accountId, steamId } = merc;
	if (steamId) {
		const rows = await db
			.collection<{ firstSeenAt?: unknown; syncedAt?: unknown }>(
				"renown_server_progress"
			)
			.find({ steamId }, { projection: { firstSeenAt: 1, syncedAt: 1 } })
			.limit(64)
			.toArray();
		for (const row of rows) {
			candidates.push({
				at: validDate(row.firstSeenAt) ?? validDate(row.syncedAt),
				source: "played",
			});
		}
		const firstRun = await db
			.collection<{ firstSeenAt?: unknown; syncedAt?: unknown }>(
				"renown_run_sessions"
			)
			.find({ steamId }, { projection: { firstSeenAt: 1, syncedAt: 1 } })
			.sort({ syncedAt: 1 })
			.limit(1)
			.toArray();
		for (const run of firstRun) {
			candidates.push({
				at: validDate(run.firstSeenAt) ?? validDate(run.syncedAt),
				source: "played",
			});
		}
	}
	const enlistmentFilter = steamId
		? accountId
			? { $or: [{ steamId }, { _id: accountId }] }
			: { steamId }
		: accountId
			? { _id: accountId }
			: null;
	if (enlistmentFilter) {
		const enlistments = await db
			.collection<{ _id: string; enlistedAt?: unknown }>("renown_enlistments")
			.find(enlistmentFilter, { projection: { enlistedAt: 1 } })
			.limit(4)
			.toArray();
		for (const enlistment of enlistments) {
			candidates.push({
				at: validDate(enlistment.enlistedAt),
				source: "enlisted",
			});
		}
	}
	return candidates;
}

/** A merc's years of service and club badges. */
export async function readServiceStanding(
	db: Db,
	merc: { accountId?: string | null; steamId: string | null },
	now: Date
): Promise<ServiceStanding> {
	const candidates = await serviceCandidates(db, merc);
	return serviceStanding(serviceStart(candidates, now), now);
}

/**
 * Keeps every club badge the merc has earned and hands out the ones no game
 * server has announced yet. The game server that gets one here pays its XP.
 */
export async function strikeServiceBadges(
	db: Db,
	merc: { serverId: string; steamId: string },
	badges: readonly ServiceBadge[],
	now: Date
): Promise<ServiceBadgeNews[]> {
	const { serverId, steamId } = merc;
	const collection = db.collection<StoredServiceBadge>(SERVICE_BADGES);
	await Promise.all(
		badges.map((badge) =>
			insertOnce(collection, `${steamId}:${badge.years}`, {
				announcedAt: null,
				announcedBy: null,
				earnedOn: badge.earnedOn,
				steamId,
				struckAt: now,
				xp: badge.xp,
				years: badge.years,
			})
		)
	);
	const news: ServiceBadgeNews[] = [];
	for (const badge of badges) {
		if (news.length >= SERVICE_BADGE_NEWS_MAX) {
			break;
		}
		if (
			await announceOnce(collection, `${steamId}:${badge.years}`, now, serverId)
		) {
			news.push({
				id: badge.id,
				name: badge.name,
				xp: badge.xp,
				years: badge.years,
			});
		}
	}
	return news;
}

/** Index for the badge reads, created in the background at start. */
export const ensureServiceBadgeIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run((db) => db.collection(SERVICE_BADGES).createIndex({ steamId: 1 }))
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the service badge index")
			),
			Effect.orElseSucceed(() => "")
		);
});
