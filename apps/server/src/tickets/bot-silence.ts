import { Effect } from "effect";
import type { Db } from "mongodb";

import { notifyDb } from "../notification-store";
import { Database } from "../services/database";
import { staffToTell } from "../staff-store";
import type { OutboxChannel } from "./ticket-outbox";

// Tells owners and admins once when a bot stops fetching the staff answers it
// has to send (ticket-outbox.ts). Until it is back they wait, and after a day
// they are given up. A bot that never fetched any is not set up here.

const BOT_PULLS = "renown_bot_pulls";
const NAMES: Record<OutboxChannel, string> = {
	discord: "Discord bot",
	steam: "Steam bot",
};

const LOOK_EVERY = "5 minutes";
/** A bot asks every few seconds, so this is no slow answer or restart. */
const SILENT_MS = 10 * 60_000;
/** A bot that is off for longer than this is not news. */
const NEWS_MS = 24 * 60 * 60_000;
/** The time of a pull is written at most this often. */
const WRITE_EVERY_MS = 60_000;

interface StoredBotPull {
	_id: OutboxChannel;
	at: Date;
}

const pullsOf = (db: Db) => db.collection<StoredBotPull>(BOT_PULLS);

/** Notes that a bot asked for its answers. It never fails the pull. */
export async function noteBotPull(
	db: Db,
	channel: OutboxChannel,
	now: number
): Promise<void> {
	try {
		const last = await pullsOf(db).findOne({ _id: channel });
		if (last && now - last.at.getTime() < WRITE_EVERY_MS) {
			return;
		}
		await pullsOf(db).updateOne(
			{ _id: channel },
			{ $set: { at: new Date(now) } },
			{ upsert: true }
		);
	} catch (error) {
		console.warn("Could not note the pull of a bot", error);
	}
}

/** One look. Answers how many notifications were written. */
export async function alertSilentBots(db: Db, now: Date): Promise<number> {
	const pulls = await pullsOf(db)
		.find({
			at: {
				$gte: new Date(now.getTime() - NEWS_MS),
				$lte: new Date(now.getTime() - SILENT_MS),
			},
		})
		.limit(Object.keys(NAMES).length)
		.toArray();
	if (pulls.length === 0) {
		return 0;
	}
	const staff = await staffToTell(db);
	let written = 0;
	for (const { _id, at } of pulls) {
		const since = `${at.toISOString().slice(11, 16)} UTC`;
		for (const steamId of staff) {
			const card = await notifyDb(
				db,
				steamId,
				{
					body: `The ${NAMES[_id]} has not asked for staff answers since ${since}. Players who wrote there do not get yours until it is back.`,
					dedupeKey: `bot-silent:${_id}:${at.toISOString()}`,
					kind: "announcement",
					link: "/admin/support",
					title: `The ${NAMES[_id]} does not answer`,
				},
				now
			);
			written += card ? 1 : 0;
		}
	}
	return written;
}

/** The looks, forked at start. Each waits first: after an outage of the API
 * the bots need a moment to ask again. */
export const botSilenceRounds = Effect.forever(
	Effect.sleep(LOOK_EVERY).pipe(
		Effect.andThen(
			Database.use((database) =>
				database.run((db) => alertSilentBots(db, new Date()))
			)
		),
		Effect.catchCause((cause) =>
			Effect.logWarning("The look for silent bots failed", cause)
		)
	)
);
