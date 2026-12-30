import { isPlaceholderAddress } from "@renown/emails/send";
import {
	isBannedNow,
	type MailAddressState,
	type MailAnswer,
} from "@renown/game-data";
import type { Db, ObjectId } from "mongodb";

import { insertOnce } from "../lib/mongo-once";
import { findSteamIdForUserDb, storedUserIds } from "../steam-account";

// Who gets the monthly report, and which ones went out.
//
// `renown_mail_settings` holds the choice, one document per account. No
// document means off: nobody gets a report they did not ask for.
// `renown_monthly_mails` holds one document per merc and month, written before
// the report is sent. It is what makes a report go out once: after a restart,
// with two processes, and for a merc whose Steam moved to another account.

export const MAIL_SETTINGS = "renown_mail_settings";
export const MONTHLY_MAILS = "renown_monthly_mails";

const HOUR_MS = 3_600_000;
/** A report that failed, or whose process stopped, waits this long. */
const RETRY_AFTER_MS = 4 * HOUR_MS;
/**
 * No try later than this after the first one: useSend forgets an idempotency
 * key after 24 hours, and only the key keeps a report that did arrive from
 * arriving again.
 */
const RETRY_WINDOW_MS = 20 * HOUR_MS;

interface StoredMailSettings {
	_id: string;
	/** When the switch last changed, not when it was last saved. */
	changedAt: Date;
	monthly: boolean;
}

interface StoredMonthlyMail {
	_id: string;
	firstAt: Date;
	month: string;
	sentAt: Date | null;
	steamId: string;
	triedAt: Date;
}

interface StoredUser {
	_id: string | ObjectId;
	banExpires?: unknown;
	banned?: unknown;
	email?: unknown;
	emailVerified?: unknown;
	name?: unknown;
}

/** An account a report can go to. */
export interface MailReader {
	email: string;
	name: string | null;
	steamId: string;
	userId: string;
}

function settings(db: Db) {
	return db.collection<StoredMailSettings>(MAIL_SETTINGS);
}

function monthlyMails(db: Db) {
	return db.collection<StoredMonthlyMail>(MONTHLY_MAILS);
}

function readUser(db: Db, userId: string): Promise<StoredUser | null> {
	return db
		.collection<StoredUser>("user")
		.findOne({ _id: { $in: storedUserIds(userId) } });
}

/** Steam sign-in makes an address up; it is not a mailbox. */
function addressState(user: StoredUser | null): MailAddressState {
	if (typeof user?.email !== "string" || isPlaceholderAddress(user.email)) {
		return "none";
	}
	return user.emailVerified === true ? "confirmed" : "unconfirmed";
}

export async function wantsMonthlyMail(
	db: Db,
	userId: string
): Promise<boolean> {
	return (await settings(db).findOne({ _id: userId }))?.monthly === true;
}

/** Turns the report on or off. Saving the same choice again changes nothing. */
export async function saveMonthlyMail(
	db: Db,
	userId: string,
	monthly: boolean,
	now: Date
): Promise<void> {
	const changed = await settings(db).updateOne(
		{ _id: userId, monthly: !monthly },
		{ $set: { changedAt: now, monthly } }
	);
	if (changed.matchedCount === 0) {
		await insertOnce(settings(db), userId, { changedAt: now, monthly });
	}
}

/** The setting as the account page shows it. */
export async function readMailAnswer(
	db: Db,
	userId: string
): Promise<MailAnswer> {
	const [user, monthly, steamId] = await Promise.all([
		readUser(db, userId),
		wantsMonthlyMail(db, userId),
		findSteamIdForUserDb(db, userId),
	]);
	return { address: addressState(user), monthly, steam: Boolean(steamId) };
}

/**
 * The accounts that turned the report on before `before`, a page at a time in
 * the order of their ids.
 */
export async function readChosenAfter(
	db: Db,
	after: string,
	count: number,
	before: Date
): Promise<string[]> {
	const chosen = await settings(db)
		.find({ _id: { $gt: after }, changedAt: { $lt: before }, monthly: true })
		.sort({ _id: 1 })
		.limit(count)
		.toArray();
	return chosen.map((stored) => stored._id);
}

/** The account as a reader, or null when no report can or may go to it. */
export async function readMailReader(
	db: Db,
	userId: string,
	now: number
): Promise<MailReader | null> {
	const [user, steamId] = await Promise.all([
		readUser(db, userId),
		findSteamIdForUserDb(db, userId),
	]);
	return user &&
		steamId &&
		typeof user.email === "string" &&
		addressState(user) === "confirmed" &&
		!isBannedNow(user, now)
		? {
				email: user.email,
				name: typeof user.name === "string" ? user.name : null,
				steamId,
				userId,
			}
		: null;
}

function monthlyMailId(steamId: string, month: string): string {
	return `${steamId}:${month}`;
}

/**
 * Takes the report of one merc and month for the caller to send. Only one
 * caller hears true: the first, or later one that takes over a failed try.
 */
export async function claimMonthlyMail(
	db: Db,
	steamId: string,
	month: string,
	now: Date
): Promise<boolean> {
	const _id = monthlyMailId(steamId, month);
	const first = await insertOnce(monthlyMails(db), _id, {
		firstAt: now,
		month,
		sentAt: null,
		steamId,
		triedAt: now,
	});
	if (first) {
		return true;
	}
	const again = await monthlyMails(db).updateOne(
		{
			_id,
			firstAt: { $gt: new Date(now.getTime() - RETRY_WINDOW_MS) },
			sentAt: null,
			triedAt: { $lt: new Date(now.getTime() - RETRY_AFTER_MS) },
		},
		{ $set: { triedAt: now } }
	);
	return again.modifiedCount === 1;
}

/**
 * Gives back a report claimed at `claimedAt` that surely did not go out, so
 * the next round starts afresh. One that was tried before stays as it is: the
 * earlier try may have arrived, and its window must not start again.
 */
export async function giveBackMonthlyMail(
	db: Db,
	steamId: string,
	month: string,
	claimedAt: Date
): Promise<void> {
	await monthlyMails(db).deleteOne({
		_id: monthlyMailId(steamId, month),
		firstAt: claimedAt,
		sentAt: null,
	});
}

export async function markMonthlyMailSent(
	db: Db,
	steamId: string,
	month: string,
	now: Date
): Promise<void> {
	await monthlyMails(db).updateOne(
		{ _id: monthlyMailId(steamId, month) },
		{ $set: { sentAt: now } }
	);
}

export async function createMailIndexes(db: Db): Promise<void> {
	await db.collection(MAIL_SETTINGS).createIndex({ monthly: 1, _id: 1 });
}
