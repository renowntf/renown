import type { Db } from "mongodb";

import { insertOnce } from "../lib/mongo-once";

// Notices for the bots: a staff answer or a close the player should read
// where they wrote. The Discord presence container (it holds the bot token)
// sends Discord's as a DM, and the Steam bot sends Steam's as a chat message;
// both pull them with the bot service token (routes/tickets-bot.ts) and say
// which went out. One that failed five times, or that the bot could not
// deliver at all (DMs closed, not friends), stays failed. They are kept 30
// days, then MongoDB drops them.

export const TICKET_OUTBOX = "renown_ticket_outbox";
export const OUTBOX_CHANNELS = ["discord", "steam"] as const;
export type OutboxChannel = (typeof OUTBOX_CHANNELS)[number];

const KEEP_MS = 30 * 24 * 60 * 60_000;
const ATTEMPTS_MAX = 5;
/** Notices one pull hands out. */
const PULL_MAX = 20;
/** A notice handed out comes back after this if the bot never answered. */
const LEASE_MS = 2 * 60_000;

export interface StoredNotice {
	_id: string;
	at: Date;
	attempts: number;
	channel: OutboxChannel;
	deliveredAt: Date | null;
	failedAt: Date | null;
	keepUntil: Date;
	leasedUntil: Date | null;
	/** The ticket on the site, for the player to read the thread. */
	link: string;
	text: string;
	ticket: number;
	/** The Discord user id or the SteamID64 to send to. */
	to: string;
}

export interface NoticeView {
	id: string;
	link: string;
	text: string;
	ticket: number;
	to: string;
}

export async function enqueueTicketNotice(
	db: Db,
	notice: {
		at: Date;
		channel: OutboxChannel;
		/** What it tells of: the same answer queues one notice. */
		id: string;
		link: string;
		text: string;
		ticket: number;
		to: string;
	}
): Promise<void> {
	await insertOnce(db.collection<StoredNotice>(TICKET_OUTBOX), notice.id, {
		at: notice.at,
		attempts: 0,
		channel: notice.channel,
		deliveredAt: null,
		failedAt: null,
		keepUntil: new Date(notice.at.getTime() + KEEP_MS),
		leasedUntil: null,
		link: notice.link,
		text: notice.text,
		ticket: notice.ticket,
		to: notice.to,
	});
}

/** The notices waiting for one bot, oldest first, leased to it for a while. */
export async function pullNotices(
	db: Db,
	channel: OutboxChannel,
	now: number
): Promise<NoticeView[]> {
	const collection = db.collection<StoredNotice>(TICKET_OUTBOX);
	const waiting = await collection
		.find({ channel, deliveredAt: null, failedAt: null })
		.sort({ at: 1 })
		.limit(PULL_MAX * 3)
		.toArray();
	const free = waiting
		.filter((notice) => !notice.leasedUntil || notice.leasedUntil.getTime() <= now)
		.slice(0, PULL_MAX);
	for (const notice of free) {
		const attempts = notice.attempts + 1;
		await collection.updateOne(
			{ _id: notice._id },
			{
				$set: {
					attempts,
					leasedUntil: new Date(now + LEASE_MS),
					...(attempts > ATTEMPTS_MAX ? { failedAt: new Date(now) } : {}),
				},
			}
		);
	}
	return free
		.filter((notice) => notice.attempts + 1 <= ATTEMPTS_MAX)
		.map((notice) => ({
			id: notice._id,
			link: notice.link,
			text: notice.text,
			ticket: notice.ticket,
			to: notice.to,
		}));
}

/** What the bot sent and what it could not send at all. */
export async function ackNotices(
	db: Db,
	channel: OutboxChannel,
	ack: { delivered: readonly string[]; failed: readonly string[] },
	now: number
): Promise<number> {
	const collection = db.collection<StoredNotice>(TICKET_OUTBOX);
	let changed = 0;
	const at = new Date(now);
	for (const [ids, delivered] of [
		[ack.delivered, true],
		[ack.failed, false],
	] as const) {
		for (const id of ids) {
			const result = await collection.updateOne(
				{ _id: id, channel, deliveredAt: null },
				{
					$set: delivered
						? { deliveredAt: at, leasedUntil: null }
						: { failedAt: at, leasedUntil: null },
				}
			);
			changed += result.modifiedCount;
		}
	}
	return changed;
}
