import { Effect } from "effect";
import type { Db, ObjectId } from "mongodb";

import { isDuplicateKey } from "./lib/mongo-once";
import { Database } from "./services/database";
import { storedUserIds } from "./steam-account";

// The Renown numbers: every player gets one, in the order they first signed
// in (the ID card on the profile, @renown/game-data member-card.ts). They
// live in a collection of their own; no account document is ever changed.
//
// The rules, and what keeps them:
// - One number per account: the account ID is the row's `_id`.
// - One account per number: a unique index, made before the first number.
// - In order of first sign-in: a round goes through the accounts one by one
//   and only moves on when the one before has a number. Two rounds at once
//   walk the same list, and MongoDB lets one of them write each row.
// - Safe to repeat: an account with a number is passed over.
// - Never used again: a row stays when its account is deleted, and the next
//   number is one past the highest ever given.
// - Players only: an account with a real Steam sign-in. The developer
//   account, seeds and bots have no such Steam ID.

export const MEMBER_NUMBERS = "renown_member_numbers";

/** Individual Steam accounts count up from here. The developer sign-in uses
 * exactly this ID, which belongs to nobody. */
const FIRST_STEAM_ID = 76_561_197_960_265_728n;
const LAST_STEAM_ID = FIRST_STEAM_ID + 0xff_ff_ff_ffn;
const STEAM_ID_64 = /^[0-9]{17}$/;
const USER_BATCH = 500;
/** Tries for one account against other rounds before this one gives up. */
const MAX_TRIES = 100;
const ROUND_EVERY = "10 minutes";

export interface StoredMemberNumber {
	/** The account ID. */
	_id: string;
	firstSignInAt: Date;
	givenAt: Date;
	number: number;
	steamId: string;
}

interface NewMember {
	firstSignInAt: Date;
	steamId: string;
	userId: string;
}

/** A Steam ID of a person, not the developer sign-in or a made-up one. */
export function isPlayerSteamId(value: unknown): value is string {
	if (!(typeof value === "string" && STEAM_ID_64.test(value))) {
		return false;
	}
	const id = BigInt(value);
	return id > FIRST_STEAM_ID && id <= LAST_STEAM_ID;
}

function numbersOf(db: Db) {
	return db.collection<StoredMemberNumber>(MEMBER_NUMBERS);
}

/** When an account was made, or null for a row without a readable date. */
function createdAtOf(value: unknown): Date | null {
	const date =
		value instanceof Date || typeof value === "string" ? new Date(value) : null;
	return date && !Number.isNaN(date.getTime()) ? date : null;
}

/** First sign-in first; the account ID settles a tie. */
function byFirstSignIn(left: NewMember, right: NewMember): number {
	const gap = left.firstSignInAt.getTime() - right.firstSignInAt.getTime();
	if (gap !== 0) {
		return gap;
	}
	return left.userId < right.userId ? -1 : 1;
}

/** The players without a number, in the order they get one. */
async function waitingMembers(db: Db): Promise<NewMember[]> {
	const [accounts, given] = await Promise.all([
		db
			.collection<{
				accountId?: unknown;
				userId?: string | ObjectId;
			}>("account")
			.find(
				{ providerId: "steam" },
				{ projection: { accountId: 1, userId: 1 } }
			)
			.toArray(),
		numbersOf(db)
			.find({}, { projection: { _id: 1 } })
			.toArray(),
	]);
	const done = new Set(given.map((row) => row._id));
	const steamIds = new Map<string, string>();
	for (const account of accounts) {
		const userId = account.userId ? String(account.userId) : "";
		if (userId && !done.has(userId) && isPlayerSteamId(account.accountId)) {
			steamIds.set(userId, account.accountId);
		}
	}
	const waiting: NewMember[] = [];
	const ids = [...steamIds.keys()];
	for (let start = 0; start < ids.length; start += USER_BATCH) {
		const users = await db
			.collection<{ _id: string | ObjectId; createdAt?: unknown }>("user")
			.find({
				_id: {
					$in: ids.slice(start, start + USER_BATCH).flatMap(storedUserIds),
				},
			})
			.toArray();
		for (const user of users) {
			const userId = String(user._id);
			const steamId = steamIds.get(userId);
			const firstSignInAt = createdAtOf(user.createdAt);
			if (steamId && firstSignInAt) {
				waiting.push({ firstSignInAt, steamId, userId });
			}
		}
	}
	return waiting.sort(byFirstSignIn);
}

/** Gives one player the next number. False when another round was first. */
async function giveNumber(
	db: Db,
	member: NewMember,
	now: Date
): Promise<boolean> {
	const numbers = numbersOf(db);
	for (let attempt = 0; attempt < MAX_TRIES; attempt += 1) {
		const [highest] = await numbers
			.find({})
			.sort({ number: -1 })
			.limit(1)
			.toArray();
		try {
			await numbers.insertOne({
				_id: member.userId,
				firstSignInAt: member.firstSignInAt,
				givenAt: now,
				number: (highest?.number ?? 0) + 1,
				steamId: member.steamId,
			});
			return true;
		} catch (error) {
			if (!isDuplicateKey(error)) {
				throw error;
			}
			// Either this player has a number now, or another player took this
			// one a moment ago: look, and try the next.
			if (await numbers.findOne({ _id: member.userId })) {
				return false;
			}
		}
	}
	// Going on would put later players in front of this one.
	throw new Error("The Renown numbers are too busy; the next round goes on");
}

/**
 * One round: every player who has no number yet gets one, in order. Answers
 * how many it gave. The unique index comes first: without it nobody gets one.
 */
export async function giveMemberNumbers(db: Db, now: Date): Promise<number> {
	await numbersOf(db).createIndex({ number: 1 }, { unique: true });
	let given = 0;
	for (const member of await waitingMembers(db)) {
		if (await giveNumber(db, member, now)) {
			given += 1;
		}
	}
	return given;
}

/**
 * One player's number and how many players have one. A player who just signed
 * in gets theirs here, after everybody who was before them. Null for an
 * account that gets no number.
 */
export async function readMemberNumber(
	db: Db,
	member: { steamId: string; userId: string },
	now: Date
): Promise<{ row: StoredMemberNumber; total: number } | null> {
	if (!isPlayerSteamId(member.steamId)) {
		return null;
	}
	const numbers = numbersOf(db);
	let row = await numbers.findOne({ _id: member.userId });
	if (!row) {
		await giveMemberNumbers(db, now);
		row = await numbers.findOne({ _id: member.userId });
	}
	return row ? { row, total: await numbers.countDocuments({}) } : null;
}

/** The rounds that give new players their number, forked at start. */
export const memberNumberRounds = Effect.forever(
	Database.use((database) =>
		database.run((db) => giveMemberNumbers(db, new Date()))
	).pipe(
		Effect.catchCause((cause) =>
			Effect.logWarning("The Renown numbers round failed", cause)
		),
		Effect.andThen(Effect.sleep(ROUND_EVERY))
	)
);
