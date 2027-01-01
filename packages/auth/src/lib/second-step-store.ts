// The second step's rows: the authenticator (Better Auth's twoFactor table),
// passkeys, and the marks on the session that say when it was passed.
// Everything that may happen once (a code, a confirmation) is claimed with
// one guarded write, so two requests at the same moment can't both have it.

import type { GenericEndpointContext } from "better-auth";
import { symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";
import {
	CONFIRM_ONCE_MS,
	FRESH_SIGN_IN_MS,
	type SecondStepMethods,
} from "@renown/game-data";

import { matchingStep } from "./second-step-totp";

/** Wrong codes in a row before the account waits. */
export const MAX_WRONG_CODES = 5;
export const LOCK_SECONDS = 15 * 60;

type Context = GenericEndpointContext;

export interface AppRow {
	backupCodes: string;
	id: string;
	lockedUntil?: Date | string | null;
	secret: string;
	verified?: boolean | null;
}

export interface PasskeyRow {
	counter: number;
	credentialID: string;
	id: string;
	publicKey: string;
	transports?: string | null;
	userId: string;
}

const byUser = (userId: string) => [{ field: "userId", value: userId }];
const byId = (id: string) => ({ field: "id", value: id });

export async function readApp(
	ctx: Context,
	userId: string
): Promise<AppRow | null> {
	return await ctx.context.adapter.findOne<AppRow>({
		model: "twoFactor",
		where: byUser(userId),
	});
}

/** False while the first code of a new authenticator is still to come. */
export function isAppOn(row: AppRow | null): row is AppRow {
	return row !== null && row.verified !== false;
}

export async function readPasskeys(
	ctx: Context,
	userId: string
): Promise<PasskeyRow[]> {
	return await ctx.context.adapter.findMany<PasskeyRow>({
		model: "passkey",
		where: byUser(userId),
	});
}

export async function readMethods(
	ctx: Context,
	userId: string
): Promise<SecondStepMethods> {
	const [app, passkeys] = await Promise.all([
		readApp(ctx, userId),
		readPasskeys(ctx, userId),
	]);
	return { app: isAppOn(app), passkeys: passkeys.length };
}

/** When a session was signed in, for the rule that a new way to sign in needs
 *  a sign-in of today. One from the game's window never counts as new. */
export function isFreshSignIn(
	session: { createdAt: Date | string; inGame?: unknown },
	now: number
): boolean {
	return (
		session.inGame !== true &&
		now - new Date(session.createdAt).getTime() <= FRESH_SIGN_IN_MS
	);
}

export function isLocked(row: AppRow, now: number): boolean {
	return !!row.lockedUntil && new Date(row.lockedUntil).getTime() > now;
}

/**
 * Counts one try before the code is checked, so many tries sent at once get
 * no more than the limit. False: the account waits.
 */
export async function beginTry(
	ctx: Context,
	row: AppRow,
	now: number
): Promise<boolean> {
	if (isLocked(row, now)) {
		return false;
	}
	if (row.lockedUntil) {
		await ctx.context.adapter.incrementOne({
			increment: {},
			model: "twoFactor",
			set: { failedVerificationCount: 0, lockedUntil: null },
			where: [
				byId(row.id),
				{ field: "lockedUntil", operator: "lte", value: new Date(now) },
			],
		});
	}
	const counted = await ctx.context.adapter.incrementOne<{
		failedVerificationCount?: number;
	}>({
		increment: { failedVerificationCount: 1 },
		model: "twoFactor",
		where: [
			byId(row.id),
			{
				field: "failedVerificationCount",
				operator: "lt",
				value: MAX_WRONG_CODES,
			},
		],
	});
	if (!counted || (counted.failedVerificationCount ?? 0) >= MAX_WRONG_CODES) {
		await ctx.context.adapter.update({
			model: "twoFactor",
			update: { lockedUntil: new Date(now + LOCK_SECONDS * 1000) },
			where: [byId(row.id)],
		});
	}
	return counted !== null;
}

/** A right code ends the count. */
export async function clearTries(ctx: Context, row: AppRow): Promise<void> {
	await ctx.context.adapter.update({
		model: "twoFactor",
		update: { failedVerificationCount: 0, lockedUntil: null },
		where: [byId(row.id)],
	});
}

/** The step an authenticator code belongs to, or null when it is wrong. */
export async function readAppCode(
	ctx: Context,
	row: AppRow,
	code: string,
	now: number
): Promise<number | null> {
	const secret = await symmetricDecrypt({
		data: row.secret,
		key: ctx.context.secretConfig,
	});
	return matchingStep(secret, code, now);
}

/** Uses up an authenticator code. False when it, or a later one, was used. */
export async function claimAppCode(
	ctx: Context,
	row: AppRow,
	step: number
): Promise<boolean> {
	const claimed = await ctx.context.adapter.incrementOne({
		increment: {},
		model: "twoFactor",
		set: { lastUsedStep: step },
		where: [
			byId(row.id),
			{ field: "lastUsedStep", operator: "lt", value: step },
		],
	});
	return claimed !== null;
}

export async function readRecoveryCodes(
	ctx: Context,
	row: AppRow
): Promise<string[]> {
	const list: unknown = JSON.parse(
		await symmetricDecrypt({
			data: row.backupCodes,
			key: ctx.context.secretConfig,
		})
	);
	return Array.isArray(list)
		? list.filter((code): code is string => typeof code === "string")
		: [];
}

/** Uses up a recovery code. False when it is wrong or was used. */
export async function spendRecoveryCode(
	ctx: Context,
	row: AppRow,
	code: string
): Promise<boolean> {
	const codes = await readRecoveryCodes(ctx, row);
	if (!codes.includes(code)) {
		return false;
	}
	const used = await ctx.context.adapter.incrementOne({
		increment: {},
		model: "twoFactor",
		set: {
			backupCodes: await symmetricEncrypt({
				data: JSON.stringify(codes.filter((each) => each !== code)),
				key: ctx.context.secretConfig,
			}),
		},
		where: [byId(row.id), { field: "backupCodes", value: row.backupCodes }],
	});
	return used !== null;
}

/** Notes on a session that the second step was passed, for one action or all. */
export async function markPassed(
	ctx: Context,
	sessionToken: string,
	now: number,
	action?: string
): Promise<void> {
	const at = new Date(now);
	await ctx.context.internalAdapter.updateSession(sessionToken, {
		secondStepAt: at,
		...(action ? { confirmedAt: at, confirmedFor: action } : {}),
	});
}

/** Uses up the confirmation a session has for one action. */
export async function takeConfirmation(
	ctx: Context,
	sessionId: string,
	action: string,
	now: number
): Promise<boolean> {
	const taken = await ctx.context.adapter.incrementOne({
		increment: {},
		model: "session",
		set: { confirmedAt: null, confirmedFor: null },
		where: [
			byId(sessionId),
			{ field: "confirmedFor", value: action },
			{
				field: "confirmedAt",
				operator: "gte",
				value: new Date(now - CONFIRM_ONCE_MS),
			},
		],
	});
	return taken !== null;
}

/** With no way left to pass it, no session has passed it. */
export async function clearMarks(ctx: Context, userId: string): Promise<void> {
	await ctx.context.adapter.updateMany({
		model: "session",
		update: { confirmedAt: null, confirmedFor: null, secondStepAt: null },
		where: byUser(userId),
	});
}

/** An authenticator whose first code was never entered (isAppOn is false). */
const UNFINISHED = { field: "verified", value: false };

async function dropUnfinishedApp(ctx: Context, userId: string): Promise<void> {
	await ctx.context.adapter.deleteMany({
		model: "twoFactor",
		where: [...byUser(userId), UNFINISHED],
	});
}

/**
 * Moves every way to pass it from one account to another (account joins). An
 * account has one authenticator, so a finished one takes the place of a
 * set-up that was never finished, and an unfinished one does not move.
 */
export async function moveMethods(
	ctx: Context,
	fromUserId: string,
	intoUserId: string
): Promise<void> {
	await dropUnfinishedApp(ctx, fromUserId);
	if (await readApp(ctx, fromUserId)) {
		await dropUnfinishedApp(ctx, intoUserId);
	}
	for (const model of ["twoFactor", "passkey"]) {
		await ctx.context.adapter.updateMany({
			model,
			update: { userId: intoUserId },
			where: byUser(fromUserId),
		});
	}
}
