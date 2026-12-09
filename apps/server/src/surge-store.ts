import {
	extraSurgeId,
	normalizeSurgeConfig,
	PLAY_PATH,
	type Surge,
	SURGE_EFFECTS,
	SURGE_FLASH_RULES,
	SURGE_LABELS,
	SURGE_NOTICE_MINUTES,
	surgeClashProblem,
	type SurgeConfig,
	type SurgeKind,
	type SurgeOverrides,
	surgesAnswer,
	surgeTimeline,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { insertOnce } from "./lib/mongo-once";
import { notifyDb } from "./notification-store";
import { Database } from "./services/database";
import { ONLINE_WINDOW_MS } from "./store";

// Surge events (game-data surges.ts): the Admin's settings, the Flash Rushes
// and admin starts, cancelled ids, the Flash Rush watch and the reminders.
// The day's plan itself is never stored: it comes from the seed, so the API,
// the site and the game servers work it out the same way. The XP check on
// sync is in surge-claims.ts.

export const SURGE_SETTINGS = "renown_surge_settings";
export const SURGE_EXTRAS = "renown_surge_extras";
export const SURGE_CANCELLED = "renown_surge_cancelled";
export const SURGE_STATE = "renown_surge_state";
export const SURGE_REMINDERS = "renown_surge_reminders";
export const SURGE_NOTICES = "renown_surge_notices";

const MINUTE = 60_000;
const DAY = 86_400_000;
/** Mercs told about one event at most; the rest are not told. */
const REMINDER_FANOUT_MAX = 5000;

interface StoredSettings {
	_id: string;
	config: unknown;
	updatedAt: Date;
	updatedBy: string;
}

interface StoredExtra {
	_id: string;
	createdAt: Date;
	createdBy: string;
	endsAt: Date;
	kind: SurgeKind;
	source: "admin" | "flash";
	startsAt: Date;
}

interface StoredCancelled {
	_id: string;
	at: Date;
	by: string;
	startsAt: Date;
}

interface StoredState {
	_id: string;
	checkedAt: Date;
	players: number;
	quietSince: Date | null;
}

interface StoredReminder {
	_id: string;
	at: Date;
	on: boolean;
}

/** What every answer about surges reads: the settings and the overrides. */
export interface SurgeSetup {
	config: SurgeConfig;
	overrides: SurgeOverrides;
}

export type SurgeRefusal = { error: string; status: 400 | 404 | 409 };

function extraSurge(doc: StoredExtra): Surge {
	return {
		endsAt: doc.endsAt.toISOString(),
		flash: true,
		id: doc._id,
		kind: doc.kind,
		startsAt: doc.startsAt.toISOString(),
	};
}

export async function readSurgeConfig(db: Db): Promise<SurgeConfig> {
	const stored = await db
		.collection<StoredSettings>(SURGE_SETTINGS)
		.findOne({ _id: "current" });
	return normalizeSurgeConfig(stored?.config);
}

/** The settings and every extra or cancelled event from two days either side. */
export async function readSurgeSetup(db: Db, now: Date): Promise<SurgeSetup> {
	const from = new Date(now.getTime() - 2 * DAY);
	const to = new Date(now.getTime() + 2 * DAY);
	const [config, extras, cancelled] = await Promise.all([
		readSurgeConfig(db),
		db
			.collection<StoredExtra>(SURGE_EXTRAS)
			.find({ startsAt: { $gte: from, $lte: to } })
			.limit(200)
			.toArray(),
		db
			.collection<StoredCancelled>(SURGE_CANCELLED)
			.find({ startsAt: { $gte: from, $lte: to } })
			.limit(500)
			.toArray(),
	]);
	return {
		config,
		overrides: {
			cancelled: cancelled.map((doc) => doc._id),
			extra: extras.map(extraSurge),
		},
	};
}

export function saveSurgeConfig(
	db: Db,
	config: SurgeConfig,
	by: string,
	now: Date
) {
	return db
		.collection<StoredSettings>(SURGE_SETTINGS)
		.updateOne(
			{ _id: "current" },
			{ $set: { config, updatedAt: now, updatedBy: by } },
			{ upsert: true }
		);
}

/** An event for the game servers: the ISO times and the same in Unix seconds. */
function wire(surge: Surge) {
	return {
		...surge,
		endsAtUnix: Math.floor(Date.parse(surge.endsAt) / 1000),
		startsAtUnix: Math.floor(Date.parse(surge.startsAt) / 1000),
	};
}

/** `GET /api/renown/surges/server`: the public answer, Unix times and effects. */
export function serverSurgesAnswer(now: Date, setup: SurgeSetup) {
	const answer = surgesAnswer(now, setup.config, setup.overrides);
	return {
		active: answer.active ? wire(answer.active) : null,
		effects: SURGE_EFFECTS,
		labels: SURGE_LABELS,
		now: answer.now,
		nowUnix: Math.floor(now.getTime() / 1000),
		upcoming: answer.upcoming.slice(0, 16).map(wire),
	};
}

/** How many extra events of a source start on the UTC day of `now`. */
async function extrasToday(
	db: Db,
	source: "admin" | "flash",
	now: Date
): Promise<number> {
	const day = Date.UTC(
		now.getUTCFullYear(),
		now.getUTCMonth(),
		now.getUTCDate()
	);
	return db.collection<StoredExtra>(SURGE_EXTRAS).countDocuments({
		createdAt: { $gte: new Date(day), $lt: new Date(day + DAY) },
		source,
	});
}

/** Writes one extra event, once per id; false when the id was taken. */
async function addExtra(db: Db, extra: StoredExtra): Promise<boolean> {
	const { _id, ...fields } = extra;
	const written = await insertOnce(
		db.collection<StoredExtra>(SURGE_EXTRAS),
		_id,
		fields
	);
	return written;
}

/**
 * An admin starts an event: it begins after the notice (10 minutes), for
 * the length the settings give its kind, if it keeps the gap.
 */
export async function startSurge(
	db: Db,
	kind: SurgeKind,
	by: string,
	now: Date
): Promise<SurgeRefusal | { surge: Surge }> {
	const setup = await readSurgeSetup(db, now);
	const startsAt = new Date(now.getTime() + SURGE_NOTICE_MINUTES * MINUTE);
	const endsAt = new Date(
		startsAt.getTime() + setup.config[kind].minutes * MINUTE
	);
	const n = (await extrasToday(db, "admin", now)) + 1;
	const surge: Surge = {
		endsAt: endsAt.toISOString(),
		flash: true,
		id: extraSurgeId("admin", now, n),
		kind,
		startsAt: startsAt.toISOString(),
	};
	const timeline = surgeTimeline(
		now,
		new Date(endsAt.getTime() + DAY),
		setup.config,
		setup.overrides
	);
	const clash = surgeClashProblem(surge, timeline);
	if (clash) {
		return { error: clash, status: 409 };
	}
	const added = await addExtra(db, {
		_id: surge.id,
		createdAt: now,
		createdBy: by,
		endsAt,
		kind,
		source: "admin",
		startsAt,
	});
	return added
		? { surge }
		: { error: "Another admin just started one; try again", status: 409 };
}

/** An admin cancels an event that has not started yet. */
export async function cancelSurge(
	db: Db,
	id: string,
	by: string,
	now: Date
): Promise<SurgeRefusal | { cancelled: Surge }> {
	const setup = await readSurgeSetup(db, now);
	const timeline = surgeTimeline(
		now,
		new Date(now.getTime() + 2 * DAY),
		setup.config,
		setup.overrides
	);
	const surge = timeline.find((entry) => entry.id === id);
	if (!surge) {
		return { error: "No upcoming event has this id", status: 404 };
	}
	if (Date.parse(surge.startsAt) <= now.getTime()) {
		return { error: "That event has already started", status: 409 };
	}
	await insertOnce(db.collection<StoredCancelled>(SURGE_CANCELLED), id, {
		at: now,
		by,
		startsAt: new Date(surge.startsAt),
	});
	return { cancelled: surge };
}

/** Mercs on the whole network now, from the live heartbeats. */
async function networkPlayers(db: Db, now: Date): Promise<number> {
	const live = await db
		.collection("renown_server_heartbeats")
		.find({ syncedAt: { $gte: new Date(now.getTime() - ONLINE_WINDOW_MS) } })
		.limit(500)
		.toArray();
	return live.reduce(
		(sum, server) =>
			sum +
			(typeof server.players === "number" && server.players > 0
				? server.players
				: 0),
		0
	);
}

/**
 * The Flash Rush watch, run on each game server poll: with fewer than 4
 * mercs on the whole network for 30 minutes and nothing due in the next
 * 60, one extra Rush starts 10 minutes later, at most the setting a day.
 * Null when none was added.
 */
export async function watchForFlashRush(
	db: Db,
	setup: SurgeSetup,
	now: Date
): Promise<Surge | null> {
	const players = await networkPlayers(db, now);
	const state = db.collection<StoredState>(SURGE_STATE);
	const quiet = players < SURGE_FLASH_RULES.players;
	const before = await state.findOne({ _id: "network" });
	const quietSince = quiet ? (before?.quietSince ?? now) : null;
	await state.updateOne(
		{ _id: "network" },
		{ $set: { checkedAt: now, players, quietSince } },
		{ upsert: true }
	);
	const { config, overrides } = setup;
	if (
		!(quietSince && config.flash.enabled && config.double_xp.enabled) ||
		now.getTime() - quietSince.getTime() <
			SURGE_FLASH_RULES.quietMinutes * MINUTE
	) {
		return null;
	}
	const clearUntil = now.getTime() + SURGE_FLASH_RULES.clearMinutes * MINUTE;
	const timeline = surgeTimeline(
		now,
		new Date(clearUntil + DAY),
		config,
		overrides
	);
	if (timeline.some((surge) => Date.parse(surge.startsAt) <= clearUntil)) {
		return null;
	}
	const today = await extrasToday(db, "flash", now);
	if (today >= config.flash.perDay) {
		return null;
	}
	const startsAt = new Date(now.getTime() + SURGE_NOTICE_MINUTES * MINUTE);
	const endsAt = new Date(
		startsAt.getTime() + config.double_xp.minutes * MINUTE
	);
	const surge: Surge = {
		endsAt: endsAt.toISOString(),
		flash: true,
		id: extraSurgeId("flash", now, today + 1),
		kind: "double_xp",
		startsAt: startsAt.toISOString(),
	};
	if (surgeClashProblem(surge, timeline)) {
		return null;
	}
	// Two servers polling at once make the same id, and only one is written.
	const added = await addExtra(db, {
		_id: surge.id,
		createdAt: now,
		createdBy: "flash",
		endsAt,
		kind: "double_xp",
		source: "flash",
		startsAt,
	});
	if (!added) {
		return null;
	}
	// The next Flash Rush needs another 30 quiet minutes.
	await state.updateOne({ _id: "network" }, { $set: { quietSince: null } });
	return surge;
}

/** Whether the merc asked to be told before each event. */
export async function readSurgeReminder(
	db: Db,
	steamId: string
): Promise<boolean> {
	const doc = await db
		.collection<StoredReminder>(SURGE_REMINDERS)
		.findOne({ _id: steamId });
	return doc?.on === true;
}

export async function setSurgeReminder(
	db: Db,
	steamId: string,
	on: boolean,
	now: Date
): Promise<void> {
	await db
		.collection<StoredReminder>(SURGE_REMINDERS)
		.updateOne({ _id: steamId }, { $set: { at: now, on } }, { upsert: true });
}

/**
 * `surge_starting` notifications: for an event due within the notice, each
 * merc who opted in is told once (one notice per event, and the dedupe key
 * per merc and event). Answers how many were told.
 */
export async function noticeSurgeStarting(
	db: Db,
	setup: SurgeSetup,
	now: Date
): Promise<number> {
	const soon = now.getTime() + SURGE_NOTICE_MINUTES * MINUTE;
	const due = surgeTimeline(
		now,
		new Date(soon),
		setup.config,
		setup.overrides
	).filter(
		(surge) =>
			Date.parse(surge.startsAt) > now.getTime() &&
			Date.parse(surge.startsAt) <= soon
	);
	let told = 0;
	for (const surge of due) {
		const claimed = await insertOnce(
			db.collection<{ _id: string; at: Date }>(SURGE_NOTICES),
			surge.id,
			{ at: now }
		);
		if (!claimed) {
			continue;
		}
		const reminders = await db
			.collection<StoredReminder>(SURGE_REMINDERS)
			.find({ on: true })
			.limit(REMINDER_FANOUT_MAX)
			.toArray();
		const minutes = Math.max(
			1,
			Math.round((Date.parse(surge.startsAt) - now.getTime()) / MINUTE)
		);
		const label = SURGE_LABELS[surge.kind];
		const body =
			surge.kind === "double_xp"
				? `${label} in ${minutes} min: double XP on every Renown server. Grab your gear!`
				: `${label} in ${minutes} min: charged robots everywhere in Expeditions.`;
		for (const reminder of reminders) {
			const sent = await notifyDb(
				db,
				reminder._id,
				{
					body,
					data: { surgeId: surge.id },
					dedupeKey: `surge_starting:${surge.id}`,
					expiresAt: surge.endsAt,
					kind: "surge_starting",
					link: PLAY_PATH,
					title: `${label} incoming!`,
				},
				now
			);
			if (sent) told++;
		}
	}
	return told;
}

export const ensureSurgeIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run(async (db) => {
			await db.collection(SURGE_EXTRAS).createIndex({ startsAt: 1 });
			await db
				.collection(SURGE_EXTRAS)
				.createIndex({ createdAt: 1, source: 1 });
			await db.collection(SURGE_CANCELLED).createIndex({ startsAt: 1 });
			await db.collection(SURGE_REMINDERS).createIndex({ on: 1 });
			await db
				.collection(SURGE_NOTICES)
				.createIndex({ at: 1 }, { expireAfterSeconds: 7 * 86_400 });
			return db
				.collection("renown_surge_claims")
				.createIndex({ steamId: 1, surgeId: 1 });
		})
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the surge indexes")
			),
			Effect.orElseSucceed(() => "")
		);
});
