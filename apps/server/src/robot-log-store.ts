import {
	isRobotClass,
	ROBOT_CLASS_LABELS,
	ROBOT_ID_PATTERN,
	type RobotCatalog,
	type RobotCatalogEntry,
	type RobotClass,
	type RobotLog,
	type RobotLogEntry,
	type RobotReport,
	type RobotReportAnswer,
	type RobotReportEntry,
	robotDisplayName,
	robotLogTotals,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { Database } from "./services/database";

// The robot log: which robots each merc has met and destroyed. The rules live
// in `@renown/game-data` (robot-log.ts); this module keeps them in MongoDB.
//
// - `renown_robot_batches` holds one document per counted report, keyed
//   serverId:steamId:batch, so a report sent twice is counted once. The rows
//   expire after 14 days.
// - `renown_robot_log` holds one document per merc and robot, keyed
//   steamId:robotId.
// - `renown_robots` holds one document per robot id: every robot the game has
//   shown to anybody.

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
	class: RobotClass;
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

function isDuplicateKey(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		(error as { code?: unknown }).code === 11_000
	);
}

/**
 * Runs an upsert, once more when it lost a race: two upserts of the same new
 * `_id` at once can fail with a duplicate key, and the second try updates.
 */
export async function upsertOnce<T>(write: () => Promise<T>): Promise<T> {
	try {
		return await write();
	} catch (error) {
		if (!isDuplicateKey(error)) {
			throw error;
		}
		return await write();
	}
}

/** The name a robot is logged under: "TFBot" and blanks become the class. */
function loggedName(entry: RobotReportEntry): string {
	return robotDisplayName(entry.name, entry.class);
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
	return result.upsertedCount > 0;
}

/** Puts one robot in the catalog of every robot anybody has met. */
async function catalogRobot(
	db: Db,
	report: RobotReport,
	entry: RobotReportEntry,
	now: Date
): Promise<void> {
	await upsertOnce(() =>
		db.collection<StoredRobot>(ROBOTS).updateOne(
			{ _id: entry.id },
			{
				$addToSet: { missions: report.missionId },
				$set: { lastSeenAt: now },
				$setOnInsert: {
					boss: entry.boss,
					class: entry.class,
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
 */
export async function recordRobotReport(
	db: Db,
	report: RobotReport,
	now: Date
): Promise<RobotReportAnswer> {
	const batches = db.collection<StoredRobotBatch>(ROBOT_BATCHES);
	const batchId = `${report.serverId}:${report.steamId}:${report.batch}`;
	try {
		await batches.insertOne({ _id: batchId, createdAt: now });
	} catch (error) {
		if (isDuplicateKey(error)) {
			return { accepted: true, discovered: [], duplicate: true };
		}
		throw error;
	}
	try {
		const [added] = await Promise.all([
			Promise.all(
				report.robots.map((entry) => countRobot(db, report, entry, now))
			),
			Promise.all(
				report.robots.map((entry) => catalogRobot(db, report, entry, now))
			),
		]);
		const discovered = report.robots
			.filter((_entry, index) => added[index])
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

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isoDate(value: unknown): string | null {
	let date: Date | null = null;
	if (value instanceof Date) {
		date = value;
	} else if (typeof value === "string") {
		date = new Date(value);
	}
	return date && Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function count(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) && value > 0
		? Math.floor(value)
		: 0;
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
		? value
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
		destroyed: count(doc.destroyed),
		firstDestroyedAt: isoDate(doc.firstDestroyedAt),
		firstMission: text(doc.firstMission, missions[0] ?? ""),
		firstSeenAt,
		giant: flag(doc.giant),
		icon: text(doc.icon, ""),
		id,
		lastSeenAt,
		missions,
		name: text(doc.name, ROBOT_CLASS_LABELS[robotClass]),
		seen: count(doc.seen),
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
		name: text(doc.name, ROBOT_CLASS_LABELS[robotClass]),
	};
}

/** The log of a merc with no linked Steam ID, or of one who met no robot. */
export function emptyRobotLog(steamId: string | null): RobotLog {
	return { robots: [], steamId, totals: robotLogTotals([]) };
}

/** A merc's robot log, the robots met first listed first. */
export async function readRobotLog(db: Db, steamId: string): Promise<RobotLog> {
	const docs = await db
		.collection(ROBOT_LOG)
		.find({ steamId })
		.limit(LOG_LIMIT)
		.toArray();
	const robots = docs
		.map(logEntryOf)
		.filter((entry): entry is RobotLogEntry => entry !== null)
		.sort(
			(a, b) =>
				a.firstSeenAt.localeCompare(b.firstSeenAt) || a.id.localeCompare(b.id)
		);
	return { robots, steamId, totals: robotLogTotals(robots) };
}

/** Every robot any merc has met, by id. */
export async function readRobotCatalog(db: Db): Promise<RobotCatalog> {
	const docs = await db
		.collection(ROBOTS)
		.find({})
		.sort({ _id: 1 })
		.limit(CATALOG_LIMIT)
		.toArray();
	const robots = docs
		.map(catalogEntryOf)
		.filter((entry): entry is RobotCatalogEntry => entry !== null)
		.sort((a, b) => (a.id < b.id ? -1 : Number(a.id > b.id)));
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
