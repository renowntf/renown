import type { Db } from "mongodb";

import { insertOnce } from "../lib/mongo-once";

// Notices for the bots: a staff answer or a close the player should read
// where they wrote. The Discord presence container (it holds the bot token)
// sends Discord's as a DM, and the Steam bot sends Steam's as a chat message;
// both pull them with the bot service token (routes/tickets-bot.ts) and say
// which went out. One that got no answer comes back after a wait that grows
// from two minutes to an hour, for at least a day. One that the bot could not
// deliver at all (DMs closed, not friends), or not in that day, stays failed.
// They are kept 30 days, then MongoDB drops them.

export const TICKET_OUTBOX = "renown_ticket_outbox";
export const OUTBOX_CHANNELS = ["discord", "steam"] as const;
export type OutboxChannel = (typeof OUTBOX_CHANNELS)[number];

const KEEP_MS = 30 * 24 * 60 * 60_000;
/** Notices one pull hands out. */
const PULL_MAX = 20;
/**
 * A notice handed out comes back after this if the bot never answered; each
 * time after twice as long, at most WAIT_MAX_MS.
 */
const WAIT_MS = 2 * 60_000;
const WAIT_MAX_MS = 60 * 60_000;
/** Given up only after this long and this many tries: a bot can be off. */
const TRY_FOR_MS = 24 * 60 * 60_000;
const TRIES_MIN = 5;

export interface StoredNotice {
	_id: string;
	at: Date;
	/** Counted by the API before `tries`, which gave up after five. */
	attempts: number;
	channel: OutboxChannel;
	deliveredAt: Date | null;
	failedAt: Date | null;
	/** When a bot was handed it for the first time. */
	firstTriedAt?: Date | null;
	keepUntil: Date;
	/** Handed out until then; a bot gets it again after. */
	leasedUntil: Date | null;
	/** The ticket on the site, for the player to read the thread. */
	link: string;
	text: string;
	ticket: number;
	/** The Discord user id or the SteamID64 to send to. */
	to: string;
	/** How often a bot was handed it. */
	tries?: number;
}

export interface NoticeView {
	/**
	 * Handed out before without an answer: it may have gone out, so the bot
	 * looks for it in the chat first.
	 */
	again: boolean;
	/** When staff wrote it: a message from before is not this one. */
	at: string;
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

/** How long a notice handed out for the `tries`th time stays with the bot. */
function waitAfter(tries: number): number {
	return Math.min(WAIT_MAX_MS, WAIT_MS * 2 ** (tries - 1));
}

/** The notices waiting for one bot, oldest first, leased to it for a while. */
export async function pullNotices(
	db: Db,
	channel: OutboxChannel,
	now: number
): Promise<NoticeView[]> {
	const collection = db.collection<StoredNotice>(TICKET_OUTBOX);
	const at = new Date(now);
	const waiting = await collection
		.find({
			$or: [{ leasedUntil: null }, { leasedUntil: { $lte: at } }],
			channel,
			deliveredAt: null,
			failedAt: null,
		})
		.sort({ at: 1 })
		.limit(PULL_MAX)
		.toArray();
	const handed: NoticeView[] = [];
	for (const notice of waiting) {
		const before = notice.tries ?? 0;
		const firstTriedAt = notice.firstTriedAt ?? at;
		const isOver =
			before >= TRIES_MIN && now - firstTriedAt.getTime() >= TRY_FOR_MS;
		const tries = before + 1;
		// Only while it is as it was read: of two pulls at once, one gets it.
		const leased = await collection.updateOne(
			{
				_id: notice._id,
				deliveredAt: null,
				failedAt: null,
				leasedUntil: notice.leasedUntil,
			},
			{
				$set: isOver
					? { failedAt: at }
					: {
							firstTriedAt,
							leasedUntil: new Date(now + waitAfter(tries)),
							tries,
						},
			}
		);
		if (isOver || leased.matchedCount === 0) {
			continue;
		}
		handed.push({
			again: before + notice.attempts > 0,
			at: notice.at.toISOString(),
			id: notice._id,
			link: notice.link,
			text: notice.text,
			ticket: notice.ticket,
			to: notice.to,
		});
	}
	return handed;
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
