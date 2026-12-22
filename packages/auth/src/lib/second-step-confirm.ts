// "Confirm it's you" for someone who is signed in: an authenticator code, a
// recovery code or a passkey. It makes no new session; it notes on this one
// when the second step was passed, and for which action when one was named.

import {
	CONFIRM_ACTION_PATTERN,
	FRESH_SIGN_IN_MS,
	hasSecondStep,
	type SecondStepStatus,
} from "@renown/game-data";
import {
	type AuthenticationResponseJSON,
	type AuthenticatorTransportFuture,
	generateAuthenticationOptions,
	verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import type { GenericEndpointContext } from "better-auth";
import {
	APIError,
	createAuthEndpoint,
	sessionMiddleware,
} from "better-auth/api";
import { z } from "zod";

import { reportSecondStep } from "./second-step-events";
import { reportWrongCode } from "./second-step-gates";
import {
	type AppRow,
	beginTry,
	claimAppCode,
	clearTries,
	isAppOn,
	markPassed,
	type PasskeyRow,
	readApp,
	readAppCode,
	readPasskeys,
	readRecoveryCodes,
	spendRecoveryCode,
} from "./second-step-store";

type Context = GenericEndpointContext;

export const CONFIRM_PATH = "/second-step/confirm";
const PASSKEY_WAIT_MS = 5 * 60_000;

/** Where passkeys are made and used: the site, not the API. */
export interface PasskeySite {
	origin: string;
	rpID: string;
}

const confirmBodySchema = z.intersection(
	z.object({ action: z.string().regex(CONFIRM_ACTION_PATTERN).optional() }),
	z.discriminatedUnion("method", [
		z.object({ code: z.string().regex(/^\d{6}$/), method: z.literal("app") }),
		z.object({
			code: z.string().trim().min(1).max(32),
			method: z.literal("recovery"),
		}),
		z.object({
			method: z.literal("passkey"),
			response: z.record(z.string(), z.unknown()),
		}),
	])
);

const challengeId = (sessionId: string) => `confirm-passkey-${sessionId}`;

const transportsOf = (row: PasskeyRow) =>
	(row.transports?.split(",").filter(Boolean) ??
		[]) as AuthenticatorTransportFuture[];

function wrong(message: string): never {
	throw APIError.fromStatus("UNAUTHORIZED", { code: "INVALID_CODE", message });
}

export const secondStepStatus = createAuthEndpoint(
	"/second-step/status",
	{ method: "GET", use: [sessionMiddleware] },
	async (ctx) => {
		const { session, user } = ctx.context.session;
		const [app, passkeys, accounts] = await Promise.all([
			readApp(ctx, user.id),
			readPasskeys(ctx, user.id),
			ctx.context.internalAdapter.findAccounts(user.id),
		]);
		const isOn = isAppOn(app);
		const methods = { app: isOn, passkeys: passkeys.length };
		const age = Date.now() - new Date(session.createdAt).getTime();
		const status: SecondStepStatus = {
			codesLeft: isOn ? (await readRecoveryCodes(ctx, app)).length : null,
			hasPassword: accounts.some(
				(account) => account.providerId === "credential" && !!account.password
			),
			methods,
			passed: !!(session as { secondStepAt?: unknown }).secondStepAt,
			signInAgain: !hasSecondStep(methods) && age > FRESH_SIGN_IN_MS,
		};
		return ctx.json(status);
	}
);

/** The question for the person's passkey. A new one replaces the last. */
export const passkeyQuestion = (site: PasskeySite) =>
	createAuthEndpoint(
		"/second-step/passkey-options",
		{ method: "POST", use: [sessionMiddleware] },
		async (ctx) => {
			const { session, user } = ctx.context.session;
			const passkeys = await readPasskeys(ctx, user.id);
			if (passkeys.length === 0) {
				throw APIError.fromStatus("BAD_REQUEST", {
					message: "This account has no passkey",
				});
			}
			const options = await generateAuthenticationOptions({
				allowCredentials: passkeys.map((row) => ({
					id: row.credentialID,
					transports: transportsOf(row),
				})),
				rpID: site.rpID,
				userVerification: "required",
			});
			const identifier = challengeId(session.id);
			await ctx.context.internalAdapter.deleteVerificationByIdentifier(
				identifier
			);
			await ctx.context.internalAdapter.createVerificationValue({
				expiresAt: new Date(Date.now() + PASSKEY_WAIT_MS),
				identifier,
				value: options.challenge,
			});
			return ctx.json(options);
		}
	);

async function checkPasskey(
	ctx: Context,
	site: PasskeySite,
	owner: { sessionId: string; userId: string },
	response: Record<string, unknown>
): Promise<boolean> {
	const asked = await ctx.context.internalAdapter.consumeVerificationValue(
		challengeId(owner.sessionId)
	);
	const row = (await readPasskeys(ctx, owner.userId)).find(
		(each) => each.credentialID === response.id
	);
	if (!(asked && row)) {
		return false;
	}
	try {
		const result = await verifyAuthenticationResponse({
			credential: {
				counter: row.counter,
				id: row.credentialID,
				publicKey: new Uint8Array(Buffer.from(row.publicKey, "base64")),
				transports: transportsOf(row),
			},
			expectedChallenge: asked.value,
			expectedOrigin: site.origin,
			expectedRPID: site.rpID,
			requireUserVerification: true,
			response: response as unknown as AuthenticationResponseJSON,
		});
		if (result.verified) {
			await ctx.context.adapter.update({
				model: "passkey",
				update: { counter: result.authenticationInfo.newCounter },
				where: [{ field: "id", value: row.id }],
			});
		}
		return result.verified;
	} catch (error) {
		ctx.context.logger.warn("A passkey answer did not check out", error);
		return false;
	}
}

/** Checks a code and uses it up. A wrong one counts toward the wait. */
async function checkCode(
	ctx: Context,
	row: AppRow,
	given: { code: string; method: "app" | "recovery" }
): Promise<boolean> {
	const now = Date.now();
	if (!(await beginTry(ctx, row, now))) {
		throw APIError.fromStatus("TOO_MANY_REQUESTS", {
			code: "ACCOUNT_TEMPORARILY_LOCKED",
			message: "Too many wrong codes. Try again in 15 minutes.",
		});
	}
	let isRight: boolean;
	if (given.method === "app") {
		const step = await readAppCode(ctx, row, given.code, now);
		isRight = step !== null && (await claimAppCode(ctx, row, step));
	} else {
		isRight = await spendRecoveryCode(ctx, row, given.code);
	}
	if (isRight) {
		await clearTries(ctx, row);
	}
	return isRight;
}

export const confirmSecondStep = (site: PasskeySite) =>
	createAuthEndpoint(
		CONFIRM_PATH,
		{ body: confirmBodySchema, method: "POST", use: [sessionMiddleware] },
		async (ctx) => {
			const { session, user } = ctx.context.session;
			const { body } = ctx;
			if (body.method === "passkey") {
				const owner = { sessionId: session.id, userId: user.id };
				if (!(await checkPasskey(ctx, site, owner, body.response))) {
					await reportSecondStep(
						{ kind: "check_failed", userId: user.id },
						ctx.context.logger
					);
					wrong("That passkey didn't work. Try again.");
				}
			} else {
				const row = await readApp(ctx, user.id);
				if (!isAppOn(row)) {
					throw APIError.fromStatus("BAD_REQUEST", {
						message: "This account has no authenticator",
					});
				}
				if (!(await checkCode(ctx, row, body))) {
					await reportWrongCode(ctx, user.id);
					wrong(
						body.method === "app"
							? "That code is wrong or was used. Wait for the next one."
							: "That recovery code is wrong or was used."
					);
				}
				if (body.method === "recovery") {
					await reportSecondStep(
						{ kind: "code_used", userId: user.id },
						ctx.context.logger
					);
				}
			}
			await markPassed(ctx, session.token, Date.now(), body.action);
			return ctx.json({ confirmed: true });
		}
	);
