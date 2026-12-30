import {
	currentRobotId,
	HALLOWEEN_BOSS_CLASS,
	type HalloweenBossLogEntry,
	halloweenBoss,
	halloweenBossLogTotals,
	isRobotClass,
	ROBOT_HEAVY_WORD,
	ROBOT_ID_PATTERN,
	type RobotCatalog,
	type RobotCatalogEntry,
	type RobotClass,
	type RobotLog,
	type RobotLogEntry,
	type RobotReport,
	type RobotReportAnswer,
	type RobotReportClass,
	type RobotReportEntry,
	robotDisplayName,
	robotLogTotals,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { claimOnce, upsertOnce } from "./lib/mongo-once";
import { isRecord, whole } from "./lib/stored-values";
import {
	currentEntries,
	isInBook,
	mergedCatalog,
	mergedLog,
} from "./robot-log-merge";
import { Database } from "./services/database";

// The robot log: which robots each merc has met and destroyed. The rules live
// in `@renown/game-data` (robot-log.ts); this module keeps them in MongoDB.
//
// - `renown_robot_batches` holds one document per counted report, keyed
//   serverId:steamId:batch, so a report sent twice is counted once. The rows
//   expire after 14 days.
// - `renown_robot_log` holds one document per merc and robot, keyed
//   steamId:robotId. A Halloween boss is a row of the class "halloween"; a
//   merc's log lists those under `bosses`, apart from the robots.
// - `renown_robots` holds one document per robot id: every robot the game has
//   shown to anybody. Halloween bosses are not in it: their roster is fixed
//   (halloween-bosses.ts).
//
// The plain Heavy was logged as "heavyweapons" before 31 Dec 2026. Those rows
// stay as they are and are read as "heavy" (currentRobotId); every report is
// counted under "heavy", whichever word the game server sends.

export const ROBOT_BATCHES = "renown_robot_batches";
export const ROBOT_LOG = "renown_robot_log";
export const ROBOTS = "renown_robots";

/** How long a batch row keeps a repeated report from counting again. */
const BATCH_TTL_SECONDS = 14 * 24 * 60 * 60;
/** Most robot names one answer lists as discovered. */
const DISCOVERED_LIMIT = 8;
/** Most robots one merc's log lists. */
const LOG_LIMIT = 5000;
/** Most robots the catalog lists. */
const CATALOG_LIMIT = 2000;

export interface StoredRobotBatch {
	_id: string;
	createdAt: Date;
}

export interface StoredRobotLogEntry {
	_id: string;
	boss: boolean;
	class: RobotReportClass;
	destroyed: number;
	firstDestroyedAt: Date | null;
	firstMission: string;
	firstSeenAt: Date;
	giant: boolean;
	icon: string;
	lastSeenAt: Date;
	missions: string[];
	name: string;
	robotId: string;
	seen: number;
	steamId: string;
}

export interface StoredRobot {
	_id: string;
	boss: boolean;
	class: RobotClass;
	firstSeenAt: Date;
	giant: boolean;
	icon: string;
	lastSeenAt: Date;
	missions: string[];
	name: string;
}

/**
 * The name a robot is logged under: "TFBot" and blanks become the class. A
 * Halloween boss is logged under the name its roster gives it.
 */
function loggedName(entry: RobotReportEntry): string {
	if (entry.class === HALLOWEEN_BOSS_CLASS) {
		return halloweenBoss(entry.id)?.name ?? entry.name;
	}
	return robotDisplayName(entry.name, entry.class);
}

/** Whether the merc met this robot under its old id already. */
async function metUnderOldId(
	db: Db,
	steamId: string,
	entry: RobotReportEntry
): Promise<boolean> {
	if (entry.id !== currentRobotId(ROBOT_HEAVY_WORD)) {
		return false;
	}
	const old = await db
		.collection<StoredRobotLogEntry>(ROBOT_LOG)
		.findOne({ _id: `${steamId}:${ROBOT_HEAVY_WORD}` });
	return old?.giant === entry.giant;
}

/** Counts one robot for the merc. True when it is new in the merc's log. */
async function countRobot(
	db: Db,
	report: RobotReport,
	entry: RobotReportEntry,
	now: Date
): Promise<boolean> {
	const log = db.collection<StoredRobotLogEntry>(ROBOT_LOG);
	const _id = `${report.steamId}:${entry.id}`;
	const result = await upsertOnce(() =>
		log.updateOne(
			{ _id },
			{
				$addToSet: { missions: report.missionId },
				$inc: { destroyed: entry.destroyed, seen: entry.seen },
				$set: { lastSeenAt: now },
				$setOnInsert: {
					boss: entry.boss,
					class: entry.class,
					firstDestroyedAt: null,
					firstMission: report.missionId,
					firstSeenAt: now,
					giant: entry.giant,
					icon: entry.icon,
					name: loggedName(entry),
					robotId: entry.id,
					steamId: report.steamId,
				},
			},
			{ upsert: true }
		)
	);
	if (entry.destroyed > 0) {
		// Only the first report with a kill sets it.
		await log.updateOne(
			{ _id, firstDestroyedAt: null },
			{ $set: { firstDestroyedAt: now } }
		);
	}
	return (
		result.upsertedCount > 0 &&
		!(await metUnderOldId(db, report.steamId, entry))
	);
}

/**
 * Puts one robot in the catalog of every robot anybody has met. A Halloween
 * boss is not a robot of any mission, so the catalog leaves it out.
 */
async function catalogRobot(
	db: Db,
	report: RobotReport,
	entry: RobotReportEntry,
	now: Date
): Promise<void> {
	const robotClass = entry.class;
	if (robotClass === HALLOWEEN_BOSS_CLASS) {
		return;
	}
	await upsertOnce(() =>
		db.collection<StoredRobot>(ROBOTS).updateOne(
			{ _id: entry.id },
			{
				$addToSet: { missions: report.missionId },
				$set: { lastSeenAt: now },
				$setOnInsert: {
					boss: entry.boss,
					class: robotClass,
					firstSeenAt: now,
					giant: entry.giant,
					icon: entry.icon,
					name: loggedName(entry),
				},
			},
			{ upsert: true }
		)
	);
}

/**
 * Counts a report of a game server in the merc's log and the catalog. A
 * report whose batch was already counted changes nothing. The report must
 * already be checked: one entry per robot id, each with a sound id.
 * `discovered` names only robots the Collector's Book has: the game server
 * announces them as new in the Book. All others are counted all the same.
 */
export async function recordRobotReport(
	db: Db,
	report: RobotReport,
	now: Date
): Promise<RobotReportAnswer> {
	const batches = db.collection<StoredRobotBatch>(ROBOT_BATCHES);
	const batchId = `${report.serverId}:${report.steamId}:${report.batch}`;
	if (!(await claimOnce(batches, { _id: batchId, createdAt: now }))) {
		return { accepted: true, discovered: [], duplicate: true };
	}
	const robots = currentEntries(report.robots);
	try {
		const [added] = await Promise.all([
			Promise.all(robots.map((entry) => countRobot(db, report, entry, now))),
			Promise.all(robots.map((entry) => catalogRobot(db, report, entry, now))),
		]);
		const discovered = robots
			.filter((entry, index) => added[index] && isInBook(entry))
			.map(loggedName)
			.slice(0, DISCOVERED_LIMIT);
		return { accepted: true, discovered, duplicate: false };
	} catch (error) {
		// Forget the batch so the game server's retry is counted. Robots
		// written before the failure count again then: a rare double count
		// beats a lost report.
		await batches.deleteOne({ _id: batchId }).catch(() => undefined);
		throw error;
	}
}

// Reads. Stored documents are read defensively: a field that is missing or
// of the wrong type falls back to a default, and a robot without a sound id,
// class or date is left out.

function isoDate(value: unknown): string | null {
	let date: Date | null = null;
	if (value instanceof Date) {
		date = value;
	} else if (typeof value === "string") {
		date = new Date(value);
	}
	return date && Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function text(value: unknown, fallback: string): string {
	return typeof value === "string" ? value : fallback;
}

function flag(value: unknown): boolean {
	return value === true;
}

function missionsOf(value: unknown): string[] {
	return Array.isArray(value)
		? value.filter((mission): mission is string => typeof mission === "string")
		: [];
}

function robotId(value: unknown): string | null {
	return typeof value === "string" && ROBOT_ID_PATTERN.test(value)
		? currentRobotId(value)
		: null;
}

function logEntryOf(doc: unknown): RobotLogEntry | null {
	if (!isRecord(doc)) {
		return null;
	}
	const id = robotId(doc.robotId);
	const robotClass = doc.class;
	if (!(id && isRobotClass(robotClass))) {
		return null;
	}
	const firstSeenAt = isoDate(doc.firstSeenAt) ?? isoDate(doc.lastSeenAt);
	const lastSeenAt = isoDate(doc.lastSeenAt) ?? firstSeenAt;
	if (!(firstSeenAt && lastSeenAt)) {
		return null;
	}
	const missions = missionsOf(doc.missions);
	return {
		boss: flag(doc.boss),
		class: robotClass,
		destroyed: whole(doc.destroyed),
		firstDestroyedAt: isoDate(doc.firstDestroyedAt),
		firstMission: text(doc.firstMission, missions[0] ?? ""),
		firstSeenAt,
		giant: flag(doc.giant),
		icon: text(doc.icon, ""),
		id,
		lastSeenAt,
		missions,
		name: robotDisplayName(text(doc.name, ""), robotClass),
		seen: whole(doc.seen),
	};
}

function catalogEntryOf(doc: unknown): RobotCatalogEntry | null {
	if (!isRecord(doc)) {
		return null;
	}
	const id = robotId(doc._id);
	const robotClass = doc.class;
	if (!(id && isRobotClass(robotClass))) {
		return null;
	}
	return {
		boss: flag(doc.boss),
		class: robotClass,
		giant: flag(doc.giant),
		icon: text(doc.icon, ""),
		id,
		missions: missionsOf(doc.missions),
		name: robotDisplayName(text(doc.name, ""), robotClass),
	};
}

/** A stored Halloween boss row, or null for anything else. */
function bossEntryOf(doc: unknown): HalloweenBossLogEntry | null {
	if (!(isRecord(doc) && doc.class === HALLOWEEN_BOSS_CLASS)) {
		return null;
	}
	const boss =
		typeof doc.robotId === "string" ? halloweenBoss(doc.robotId) : undefined;
	const firstSeenAt = isoDate(doc.firstSeenAt) ?? isoDate(doc.lastSeenAt);
	const lastSeenAt = isoDate(doc.lastSeenAt) ?? firstSeenAt;
	if (!(boss && firstSeenAt && lastSeenAt)) {
		return null;
	}
	const missions = missionsOf(doc.missions);
	return {
		defeated: whole(doc.destroyed),
		firstDefeatedAt: isoDate(doc.firstDestroyedAt),
		firstMission: text(doc.firstMission, missions[0] ?? ""),
		firstSeenAt,
		id: boss.id,
		lastSeenAt,
		missions,
		// The roster's name, whatever was stored.
		name: boss.name,
		seen: whole(doc.seen),
	};
}

/** The log of a merc with no linked Steam ID, or of one who met no robot. */
export function emptyRobotLog(steamId: string | null): RobotLog {
	return {
		bosses: [],
		bossTotals: halloweenBossLogTotals([]),
		robots: [],
		steamId,
		totals: robotLogTotals([]),
	};
}

/**
 * A merc's robot log, the robots met first listed first, and the Halloween
 * bosses in their own list.
 */
export async function readRobotLog(db: Db, steamId: string): Promise<RobotLog> {
	const docs = await db
		.collection(ROBOT_LOG)
		.find({ steamId })
		.limit(LOG_LIMIT)
		.toArray();
	const robots = mergedLog(
		docs
			.map(logEntryOf)
			.filter((entry): entry is RobotLogEntry => entry !== null)
	).sort(
		(a, b) =>
			a.firstSeenAt.localeCompare(b.firstSeenAt) || a.id.localeCompare(b.id)
	);
	const bosses = docs
		.map(bossEntryOf)
		.filter((entry): entry is HalloweenBossLogEntry => entry !== null)
		.sort(
			(a, b) =>
				a.firstSeenAt.localeCompare(b.firstSeenAt) || a.id.localeCompare(b.id)
		);
	return {
		bosses,
		bossTotals: halloweenBossLogTotals(bosses),
		robots,
		steamId,
		totals: robotLogTotals(robots),
	};
}

/** Every robot any merc has met, by id. */
export async function readRobotCatalog(db: Db): Promise<RobotCatalog> {
	const docs = await db
		.collection(ROBOTS)
		.find({})
		.sort({ _id: 1 })
		.limit(CATALOG_LIMIT)
		.toArray();
	const robots = mergedCatalog(
		docs
			.map(catalogEntryOf)
			.filter((entry): entry is RobotCatalogEntry => entry !== null)
	).sort((a, b) => (a.id < b.id ? -1 : Number(a.id > b.id)));
	return { robots };
}

/**
 * Indexes for the robot log. The server creates them in the background at
 * start, like the timer indexes.
 */
export const ensureRobotLogIndexes = Effect.gen(function* () {
	const database = yield* Database;
	const [, failed] = yield* Effect.partition(
		[
			database.run((db) =>
				db
					.collection(ROBOT_BATCHES)
					.createIndex(
						{ createdAt: 1 },
						{ expireAfterSeconds: BATCH_TTL_SECONDS }
					)
			),
			database.run((db) =>
				db.collection(ROBOT_LOG).createIndex({ steamId: 1 })
			),
		],
		(createIndex) => createIndex,
		{ concurrency: "unbounded" }
	);
	if (failed.length > 0) {
		yield* Effect.logWarning(
			`Renown could not create ${failed.length} robot log indexes`
		);
	}
});
