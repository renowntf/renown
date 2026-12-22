import {
	CONFIRM_ONCE_MS,
	hasSecondStep,
	type SecondStepMethods,
} from "@renown/game-data";
import type { Db, ObjectId } from "mongodb";

import { storedUserIds } from "./steam-account";

// Two-step sign-in as the API reads it: straight from Better Auth's own
// collections (`twoFactor`, `passkey`, `session`), which the auth package
// writes (packages/auth second-step.ts). No secret is ever read here.
//
// What happened to it goes to `renown_second_step_log` for a year.

export const SECOND_STEP_LOG = "renown_second_step_log";
export const SECOND_STEP_LOG_DAYS = 365;

type StoredId = string | ObjectId;

interface OwnedRow {
	userId: StoredId;
	verified?: boolean | null;
}

interface StoredSession {
	_id: StoredId;
	confirmedAt?: Date | null;
	confirmedFor?: string | null;
	userId?: StoredId;
}

/** One line of the log: what happened to whom, and when. */
export interface SecondStepLog {
	_id: string;
	/** What was asked for: a critical route, or the action confirmed. */
	action: string | null;
	at: Date;
	kind: string;
	userId: string;
}

/** The ways these accounts can pass the second step, by account id. */
export async function readMethods(
	db: Db,
	userIds: readonly string[]
): Promise<Map<string, SecondStepMethods>> {
	const methods = new Map<string, SecondStepMethods>(
		userIds.map((userId) => [userId, { app: false, passkeys: 0 }])
	);
	if (userIds.length === 0) {
		return methods;
	}
	const filter = { userId: { $in: userIds.flatMap(storedUserIds) } };
	const projection = { userId: 1, verified: 1 };
	const [apps, passkeys] = await Promise.all([
		db.collection<OwnedRow>("twoFactor").find(filter, { projection }).toArray(),
		db.collection<OwnedRow>("passkey").find(filter, { projection }).toArray(),
	]);
	for (const row of apps) {
		const found = methods.get(String(row.userId));
		// Not verified: its first code is still to come.
		if (found && row.verified !== false) {
			found.app = true;
		}
	}
	for (const row of passkeys) {
		const found = methods.get(String(row.userId));
		if (found) {
			found.passkeys += 1;
		}
	}
	return methods;
}

/** Whether an account has any way to pass the second step. */
export async function hasMethod(db: Db, userId: string): Promise<boolean> {
	const methods = (await readMethods(db, [userId])).get(userId);
	return methods !== undefined && hasSecondStep(methods);
}

/** Uses up the confirmation a session has for one action. */
export async function takeConfirmation(
	db: Db,
	sessionId: string,
	action: string,
	now: Date
): Promise<boolean> {
	const taken = await db.collection<StoredSession>("session").findOneAndUpdate(
		{
			_id: { $in: storedUserIds(sessionId) },
			confirmedAt: { $gte: new Date(now.getTime() - CONFIRM_ONCE_MS) },
			confirmedFor: action,
		},
		{ $set: { confirmedAt: null, confirmedFor: null } }
	);
	return taken !== null;
}

/**
 * Takes away every way an account has to pass the second step, and signs it
 * out everywhere. Safe to run again when it stopped halfway.
 */
export async function clearSecondStep(db: Db, userId: string): Promise<void> {
	const filter = { userId: { $in: storedUserIds(userId) } };
	await db.collection<OwnedRow>("twoFactor").deleteMany(filter);
	await db.collection<OwnedRow>("passkey").deleteMany(filter);
	await db
		.collection<{ _id: StoredId; twoFactorEnabled?: boolean }>("user")
		.updateOne(
			{ _id: { $in: storedUserIds(userId) } },
			{ $set: { twoFactorEnabled: false } }
		);
	await db.collection<StoredSession>("session").deleteMany(filter);
}

/** Writes one line of the log. */
export async function logSecondStep(
	db: Db,
	entry: Omit<SecondStepLog, "_id">
): Promise<void> {
	await db
		.collection<SecondStepLog>(SECOND_STEP_LOG)
		.insertOne({ _id: crypto.randomUUID(), ...entry });
}
