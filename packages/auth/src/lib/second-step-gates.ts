// The rules around Better Auth's own two-factor and passkey routes:
// - adding the first authenticator or passkey needs a sign-in from the last
//   hour; every later change to them needs a fresh confirmation;
// - an authenticator code counts once;
// - a passed second step is noted on the session it was passed on.
// The admin routes read that note (apps/server second-step-guard.ts).

import {
	confirmActions,
	FRESH_SIGN_IN_MS,
	hasSecondStep,
	SECOND_STEP_CODES,
} from "@renown/game-data";
import type { BetterAuthPlugin, GenericEndpointContext } from "better-auth";
import {
	APIError,
	createAuthMiddleware,
	getSessionFromCtx,
	isAPIError,
} from "better-auth/api";

import { ADD_EMAIL_PATH } from "./add-email";
import {
	reportSecondStep,
	type SecondStepEventKind,
} from "./second-step-events";
import {
	claimAppCode,
	clearMarks,
	isAppOn,
	isLocked,
	markPassed,
	readApp,
	readAppCode,
	readMethods,
	takeConfirmation,
} from "./second-step-store";

/** A request inside a hook; `returned` is the route's answer, after it ran. */
type Context = GenericEndpointContext & { context: { returned?: unknown } };
type Hooks = NonNullable<BetterAuthPlugin["hooks"]>;

const VERIFY_APP = "/two-factor/verify-totp";
const VERIFY_CODE = "/two-factor/verify-backup-code";
const ENABLE_APP = "/two-factor/enable";
const DISABLE_APP = "/two-factor/disable";
const MAKE_CODES = "/two-factor/generate-backup-codes";
const ADD_PASSKEY = "/passkey/generate-register-options";
const ADDED_PASSKEY = "/passkey/verify-registration";
const REMOVE_PASSKEY = "/passkey/delete-passkey";
const PASSKEY_SIGN_IN = "/passkey/verify-authentication";
const PASSKEY_SIGN_IN_OPTIONS = "/passkey/generate-authenticate-options";

/** Routes the site has no use for. The secret is shown once, when made;
 *  codes never go out by email or text; staff work through /admin. A password
 *  changes through the reset mail, a sign-in email through ADD_EMAIL_PATH and
 *  linked accounts through /account/links (apps/server account-links.ts).
 *  Open one again together with the page that needs it. */
const CLOSED = [
	"/account-info",
	"/change-email",
	"/change-password",
	"/delete-user",
	"/delete-user/callback",
	"/get-access-token",
	"/list-sessions",
	"/refresh-token",
	"/revoke-other-sessions",
	"/revoke-session",
	"/revoke-sessions",
	"/two-factor/get-totp-uri",
	"/two-factor/send-otp",
	"/two-factor/verify-otp",
	"/unlink-account",
	"/verify-password",
];

const on =
	(...paths: string[]) =>
	(ctx: { path?: string }): boolean =>
		paths.includes(ctx.path ?? "");

function refuse(
	status: "CONFLICT" | "FORBIDDEN" | "UNAUTHORIZED",
	message: string,
	body: { action?: string; code?: string } = {}
): never {
	throw APIError.fromStatus(status, { message, ...body });
}

async function sessionOf(ctx: Context) {
	const session = await getSessionFromCtx(ctx);
	return session ?? refuse("UNAUTHORIZED", "Sign in first");
}

/** Lets the request through once per confirmation of this action. */
async function needConfirmation(
	ctx: Context,
	sessionId: string,
	action: string
): Promise<void> {
	if (!(await takeConfirmation(ctx, sessionId, action, Date.now()))) {
		refuse("FORBIDDEN", "Confirm it's you to go on", {
			action,
			code: SECOND_STEP_CODES.confirm,
		});
	}
}

/** Who may add or change a way in right now. */
async function gateMethods(ctx: Context): Promise<void> {
	const { session, user } = await sessionOf(ctx);
	if (ctx.path === ENABLE_APP && isAppOn(await readApp(ctx, user.id))) {
		refuse("CONFLICT", "This account already has an authenticator");
	}
	if (hasSecondStep(await readMethods(ctx, user.id))) {
		await needConfirmation(ctx, session.id, confirmActions.methods);
		return;
	}
	const age = Date.now() - new Date(session.createdAt).getTime();
	if (age > FRESH_SIGN_IN_MS) {
		refuse("FORBIDDEN", "Sign in again to set this up", {
			code: SECOND_STEP_CODES.signInAgain,
		});
	}
}

/** Changing the sign-in email asks accounts that have a second step. */
async function gateEmail(ctx: Context): Promise<void> {
	const { session, user } = await sessionOf(ctx);
	if (hasSecondStep(await readMethods(ctx, user.id))) {
		await needConfirmation(ctx, session.id, confirmActions.email);
	}
}

/** The account a sign-in that waits for its code belongs to. */
async function waitingUserId(ctx: Context): Promise<string | null> {
	const cookie = ctx.context.createAuthCookie("two_factor");
	const waiting = await ctx.getSignedCookie(cookie.name, ctx.context.secret);
	if (!waiting) {
		return null;
	}
	const found =
		await ctx.context.internalAdapter.findVerificationValue(waiting);
	return found?.value ?? null;
}

/** An authenticator code counts once, at sign-in as anywhere else. */
async function gateAppCode(ctx: Context): Promise<void> {
	const session = await getSessionFromCtx(ctx);
	const userId = session?.user.id ?? (await waitingUserId(ctx));
	const row = userId ? await readApp(ctx, userId) : null;
	if (session && isAppOn(row)) {
		// Better Auth doesn't count wrong codes here; /second-step/confirm does.
		refuse("CONFLICT", "This account already has an authenticator");
	}
	const code: unknown = ctx.body?.code;
	const now = Date.now();
	if (!row || typeof code !== "string" || isLocked(row, now)) {
		return;
	}
	const step = await readAppCode(ctx, row, code, now);
	if (step !== null && !(await claimAppCode(ctx, row, step))) {
		refuse("UNAUTHORIZED", "That code was used. Wait for the next one.", {
			code: "INVALID_CODE",
		});
	}
}

/** Recovery codes of a signed-in account go through /second-step/confirm. */
async function gateRecoveryCode(ctx: Context): Promise<void> {
	if (await getSessionFromCtx(ctx)) {
		refuse("CONFLICT", "You are signed in already");
	}
}

async function report(ctx: Context, kind: SecondStepEventKind, userId: string) {
	await reportSecondStep({ kind, userId }, ctx.context.logger);
}

/** Notes a wrong code, and whether it was the one that locks the account. */
export async function reportWrongCode(ctx: Context, userId: string) {
	const row = await readApp(ctx, userId);
	const locked = row !== null && isLocked(row, Date.now());
	await report(ctx, locked ? "locked" : "check_failed", userId);
}

/** The session the request ends with: a new one, or the one it came with. */
async function endingSession(ctx: Context) {
	return ctx.context.newSession ?? (await getSessionFromCtx(ctx));
}

async function afterCode(ctx: Context): Promise<void> {
	if (isAPIError(ctx.context.returned)) {
		const userId = await waitingUserId(ctx);
		if (userId) {
			await reportWrongCode(ctx, userId);
		}
		return;
	}
	// Signed in already: the first code of a new authenticator.
	const isSetup = (await getSessionFromCtx(ctx)) !== null;
	const ending = await endingSession(ctx);
	if (!ending) {
		return;
	}
	await markPassed(ctx, ending.session.token, Date.now());
	if (ctx.path === VERIFY_CODE) {
		await report(ctx, "code_used", ending.user.id);
	} else if (isSetup) {
		await report(ctx, "app_added", ending.user.id);
	}
}

async function afterPasskey(ctx: Context): Promise<void> {
	const ending = isAPIError(ctx.context.returned)
		? null
		: await endingSession(ctx);
	if (!ending) {
		return;
	}
	await markPassed(ctx, ending.session.token, Date.now());
	if (ctx.path === ADDED_PASSKEY) {
		await report(ctx, "passkey_added", ending.user.id);
	}
}

async function afterChange(ctx: Context): Promise<void> {
	const ending = isAPIError(ctx.context.returned)
		? null
		: await endingSession(ctx);
	if (!ending) {
		return;
	}
	const userId = ending.user.id;
	if (ctx.path === MAKE_CODES) {
		await report(ctx, "codes_made", userId);
		return;
	}
	if (!hasSecondStep(await readMethods(ctx, userId))) {
		await clearMarks(ctx, userId);
	}
	await report(
		ctx,
		ctx.path === DISABLE_APP ? "app_removed" : "passkey_removed",
		userId
	);
}

type Options = Record<string, unknown> & { user?: Record<string, unknown> };

function returnedOptions(ctx: Context): Options | null {
	const { returned } = ctx.context;
	return returned && typeof returned === "object" && !isAPIError(returned)
		? (returned as Options)
		: null;
}

const run = (step: (ctx: Context) => Promise<object | undefined | void>) =>
	createAuthMiddleware(async (ctx) => await step(ctx));

/** Better Auth asks for a passkey without the fingerprint or PIN; a second
 *  step needs it, and the check refuses an answer without. */
async function askForPin(ctx: Context) {
	const options = returnedOptions(ctx);
	return options
		? await ctx.json({ ...options, userVerification: "required" })
		: undefined;
}

/** The passkey list of a phone shows the merc's name, not the made-up address
 *  of a Steam account. */
async function nameThePasskey(ctx: Context) {
	const options = returnedOptions(ctx);
	const name = (await getSessionFromCtx(ctx))?.user.name;
	return options?.user && name
		? await ctx.json({
				...options,
				user: { ...options.user, displayName: name, name },
			})
		: undefined;
}

export const secondStepHooks: Hooks = {
	after: [
		{ handler: run(afterCode), matcher: on(VERIFY_APP, VERIFY_CODE) },
		{
			handler: run(afterPasskey),
			matcher: on(PASSKEY_SIGN_IN, ADDED_PASSKEY),
		},
		{
			handler: run(afterChange),
			matcher: on(DISABLE_APP, MAKE_CODES, REMOVE_PASSKEY),
		},
		{ handler: run(askForPin), matcher: on(PASSKEY_SIGN_IN_OPTIONS) },
		{ handler: run(nameThePasskey), matcher: on(ADD_PASSKEY) },
	],
	before: [
		{
			handler: createAuthMiddleware(() => {
				throw APIError.fromStatus("NOT_FOUND", { message: "Not found" });
			}),
			matcher: (ctx: { path?: string }) =>
				CLOSED.includes(ctx.path ?? "") ||
				(ctx.path ?? "").startsWith("/admin/"),
		},
		{
			handler: run(gateMethods),
			matcher: on(
				ENABLE_APP,
				DISABLE_APP,
				MAKE_CODES,
				ADD_PASSKEY,
				REMOVE_PASSKEY
			),
		},
		{ handler: run(gateEmail), matcher: on(ADD_EMAIL_PATH) },
		{ handler: run(gateAppCode), matcher: on(VERIFY_APP) },
		{ handler: run(gateRecoveryCode), matcher: on(VERIFY_CODE) },
	],
};
