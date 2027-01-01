import {
	PLAY_PATH,
	type Surge,
	SURGE_LABELS,
	SURGE_NOTICE_MINUTES,
	surgeTimeline,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { insertOnce } from "./lib/mongo-once";
import { closeNotifications, notifyDb } from "./notification-store";
import { Database } from "./services/database";
import {
	readSurgeSetup,
	type StoredReminder,
	SURGE_NOTICES,
	SURGE_REMINDERS,
	type SurgeSetup,
} from "./surge-store";

// Tells the mercs who asked for it that a surge event starts soon, and takes
// that back when the event is cancelled.

const MINUTE = 60_000;
/** How often the API looks for an event that is due. */
const ROUND_EVERY = "1 minute";

/** Mercs told about one event at most; the rest are not told. */
const REMINDER_FANOUT_MAX = 5000;
/** Mercs told before the place in the list is saved again. */
const REMINDER_BATCH = 100;
/** Telling that stopped is taken up again after this. */
const NOTICE_LEASE_MS = MINUTE;

/** The telling of one event. An older API wrote only `_id` and `at`. */
interface StoredSurgeNotice {
	_id: string;
	/** The last merc told; the next ones come after it. */
	after?: string;
	at: Date;
	/** When the event was cancelled: nobody is told from then on. */
	cancelledAt?: Date;
	/** When everyone was told. Until then a later poll goes on with it. */
	doneAt?: Date | null;
	leasedUntil?: Date | null;
}

/** The telling of an event this API holds, until its lease is over. */
interface SurgeNoticeLease {
	after: string;
	leasedUntil: Date;
}

/**
 * Takes the telling of an event, new or stopped halfway. Null when everyone
 * was told, or when another poll is at it.
 */
async function leaseSurgeNotice(
	db: Db,
	surgeId: string,
	now: Date
): Promise<SurgeNoticeLease | null> {
	const notices = db.collection<StoredSurgeNotice>(SURGE_NOTICES);
	const leasedUntil = new Date(now.getTime() + NOTICE_LEASE_MS);
	const begun = await insertOnce(notices, surgeId, {
		after: "",
		at: now,
		doneAt: null,
		leasedUntil,
	});
	if (begun) {
		return { after: "", leasedUntil };
	}
	const notice = await notices.findOne({ _id: surgeId });
	const heldUntil = notice?.leasedUntil ?? null;
	if (!notice || notice.doneAt || (heldUntil && heldUntil > now)) {
		return null;
	}
	const leased = await notices.updateOne(
		{ _id: surgeId, doneAt: null, leasedUntil: heldUntil },
		{ $set: { leasedUntil } }
	);
	return leased.matchedCount === 1
		? { after: notice.after ?? "", leasedUntil }
		: null;
}

/** Closes what these mercs were told of an event. */
async function closeTold(
	db: Db,
	surgeId: string,
	steamIds: readonly string[],
	now: Date
): Promise<void> {
	await Promise.all(
		steamIds.map((steamId) =>
			closeNotifications(
				db,
				steamId,
				{ dataKey: "surgeId", dataValue: surgeId, kind: "surge_starting" },
				now
			)
		)
	);
}

/**
 * Takes back what mercs were told of an event that is cancelled, and ends a
 * telling that is still going on. A merc who has turned the reminder off
 * since then is among them too.
 */
export async function closeSurgeNotices(
	db: Db,
	surgeId: string,
	now: Date
): Promise<void> {
	const notices = db.collection<StoredSurgeNotice>(SURGE_NOTICES);
	const ended = { cancelledAt: now, doneAt: now, leasedUntil: null };
	// Nobody was told yet: a poll that read the plan before the cancel finds
	// this and tells nobody.
	if (await insertOnce(notices, surgeId, { at: now, ...ended })) {
		return;
	}
	await notices.updateOne({ _id: surgeId }, { $set: ended });
	let after: string | null = "";
	while (after !== null) {
		const reminders: StoredReminder[] = await db
			.collection<StoredReminder>(SURGE_REMINDERS)
			.find({ _id: { $gt: after } })
			.sort({ _id: 1 })
			.limit(REMINDER_BATCH)
			.toArray();
		const steamIds = reminders.map((reminder) => reminder._id);
		await closeTold(db, surgeId, steamIds, now);
		after = steamIds.length < REMINDER_BATCH ? null : (steamIds.at(-1) ?? null);
	}
}

/** Tells each merc who opted in of one event. Answers how many were told. */
async function tellSurgeStarting(
	db: Db,
	surge: Surge,
	now: Date
): Promise<number> {
	const minutes = Math.max(
		1,
		Math.round((Date.parse(surge.startsAt) - now.getTime()) / MINUTE)
	);
	const label = SURGE_LABELS[surge.kind];
	const body =
		surge.kind === "double_xp"
			? `${label} in ${minutes} min: double XP on every Renown server. Grab your gear!`
			: `${label} in ${minutes} min: charged robots everywhere in Expeditions.`;
	let told = 0;
	let asked = 0;
	let held = await leaseSurgeNotice(db, surge.id, now);
	while (held) {
		const { after, leasedUntil }: SurgeNoticeLease = held;
		const reminders = await db
			.collection<StoredReminder>(SURGE_REMINDERS)
			.find({ _id: { $gt: after }, on: true })
			.sort({ _id: 1 })
			.limit(REMINDER_BATCH)
			.toArray();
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
		asked += reminders.length;
		const isDone =
			reminders.length < REMINDER_BATCH || asked >= REMINDER_FANOUT_MAX;
		const next: SurgeNoticeLease = {
			after: reminders.at(-1)?._id ?? after,
			leasedUntil: new Date(Date.now() + NOTICE_LEASE_MS),
		};
		// Saved after the batch: one that was cut short is gone through again,
		// and the dedupe key leaves out the mercs it had told.
		const saved = await db
			.collection<StoredSurgeNotice>(SURGE_NOTICES)
			.updateOne(
				{ _id: surge.id, doneAt: null, leasedUntil },
				{ $set: { ...next, doneAt: isDone ? new Date() : null } }
			);
		if (saved.matchedCount === 0) {
			const notice = await db
				.collection<StoredSurgeNotice>(SURGE_NOTICES)
				.findOne({ _id: surge.id });
			if (notice?.cancelledAt) {
				// Cancelled during this batch: some were told after the close.
				await closeTold(
					db,
					surge.id,
					reminders.map((reminder) => reminder._id),
					new Date()
				);
			}
			return told;
		}
		held = isDone ? null : next;
	}
	return told;
}

/**
 * `surge_starting` notifications: for an event due within the notice, each
 * merc who opted in is told once (one notice per event, and the dedupe key
 * per merc and event). A telling that a restart stopped goes on with a later
 * poll. Answers how many were told.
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
		told += await tellSurgeStarting(db, surge, now);
	}
	return told;
}

/** One round: reads the plan and tells of what is due. */
export async function remindOfSurges(db: Db, now: Date): Promise<number> {
	return await noticeSurgeStarting(db, await readSurgeSetup(db, now), now);
}

/** The rounds, forked at start: a merc hears of an event also while no game
 * server asks for the plan, which runs the same telling (routes/surges.ts). */
export const surgeReminderRounds = Effect.forever(
	Database.use((database) =>
		database.run((db) => remindOfSurges(db, new Date()))
	).pipe(
		Effect.catchCause((cause) =>
			Effect.logWarning("The surge reminder round failed", cause)
		),
		Effect.andThen(Effect.sleep(ROUND_EVERY))
	)
);
