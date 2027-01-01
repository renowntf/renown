import { env } from "@renown/env/server";
import { confirmActions } from "@renown/game-data";
import type { GenericEndpointContext } from "better-auth";
import {
	APIError,
	createAuthEndpoint,
	createAuthMiddleware,
	getSessionFromCtx,
} from "better-auth/api";
import { z } from "zod";

import { isTwoStep, readSignInMethods } from "./account-join";
import { ADD_EMAIL_PATH, addEmail } from "./add-email";
import { takeConfirmation } from "./second-step-store";
import { linkSteam } from "./steam-link";
import { steamMotdEndpoints } from "./steam-motd";
import {
	invalidSteamResponse,
	STEAM_OPENID_URL,
	STEAM_STATE_COOKIE,
	STEAM_STATE_EXPIRED,
	steamFailureOutcome,
	steamQuerySchema,
	verifySteamResponse,
} from "./steam-openid-verify";
import { isSteamUser } from "./steam-profile";
import { isSteamStandInEmail, signInSteamUser } from "./steam-user";

/** The state of a sign-in that connects Steam to a signed-in account. */
const LINK_STATE = "link:";
/** Starts the state in the address of such a trip, so it is still known once
 *  the stored state is gone. It only picks the words of a late answer. */
const LINK_TRIP = "link-";
/** The state of a sign-in that started on a run's report. */
const RUN_STATE = "run:";
const startSteamQuerySchema = z.object({
	link: z.literal("1").optional(),
	// A run id as the game writes it, and nothing else: it picks the page the
	// sign-in comes back to. Any other value signs in as if none was sent.
	run: z
		.string()
		.regex(/^[a-z0-9_-]{1,64}$/)
		.optional()
		.catch(undefined),
});

function webURL(path: string): string {
	return new URL(path, env.RENOWN_WEB_URL).toString();
}

function setStateCookie(
	ctx: GenericEndpointContext,
	state: string,
	maxAge: number
) {
	ctx.setCookie(STEAM_STATE_COOKIE, state, {
		httpOnly: true,
		maxAge,
		path: "/api/auth",
		sameSite: "lax",
		secure: new URL(ctx.context.baseURL).protocol === "https:",
	});
}

/** The state of a Steam round trip, read without using it up: a browser
 *  that lost the first answer (closed early, or Steam sent it twice) may
 *  finish with the same state, as long as it still holds the state cookie
 *  and Steam confirms its new answer (Steam refuses a reused one). The row
 *  expires on its own; the cookie is cleared once the sign-in is done. */
async function steamState(ctx: SteamCallbackContext) {
	const stateCookie = ctx.getCookie(STEAM_STATE_COOKIE);
	const row = await ctx.context.internalAdapter.findVerificationValue(
		`renown:steam:${ctx.query.state}`
	);
	if (
		!stateCookie ||
		stateCookie !== ctx.query.state ||
		!row ||
		new Date(row.expiresAt).getTime() <= Date.now()
	) {
		invalidSteamResponse(STEAM_STATE_EXPIRED);
	}
	return row;
}

type SteamCallbackContext = GenericEndpointContext & {
	query: z.infer<typeof steamQuerySchema>;
};

/** The callback with Steam's answer in it. Steam leaves its fields out when
 *  the merc cancels there: that ends on the account page too. */
function withSteamAnswer(ctx: GenericEndpointContext): SteamCallbackContext {
	if (!steamQuerySchema.safeParse(ctx.query).success) {
		throw ctx.redirect(webURL("/account?steam=failed"));
	}
	return ctx as SteamCallbackContext;
}

async function finishSteamSignIn(ctx: SteamCallbackContext): Promise<never> {
	const stateVerification = await steamState(ctx);
	const expectedCallback = new URL(
		"/api/auth/steam/callback",
		ctx.context.baseURL
	);
	expectedCallback.searchParams.set("state", ctx.query.state);
	const signedFields = new Set(ctx.query["openid.signed"].split(","));
	const requiredSignedFields = [
		"op_endpoint",
		"return_to",
		"response_nonce",
		"assoc_handle",
		"signed",
		"identity",
		"claimed_id",
	];
	if (
		ctx.query["openid.mode"] !== "id_res" ||
		ctx.query["openid.identity"] !== ctx.query["openid.claimed_id"] ||
		requiredSignedFields.some((field) => !signedFields.has(field)) ||
		ctx.query["openid.op_endpoint"] !== STEAM_OPENID_URL ||
		ctx.query["openid.return_to"] !== expectedCallback.toString()
	) {
		invalidSteamResponse("Steam callback did not match the sign-in request");
	}

	const steamId = await verifySteamResponse(ctx.query);
	setStateCookie(ctx, "", 0);

	if (stateVerification.value.startsWith(LINK_STATE)) {
		// Only the account that asked may be changed, and only
		// while it is still the one signed in.
		const session = await getSessionFromCtx(ctx);
		if (
			!session ||
			session.user.id !== stateVerification.value.slice(LINK_STATE.length) ||
			!isSteamUser(session.user)
		) {
			throw ctx.redirect(webURL("/account?steam=signin"));
		}
		const outcome = await linkSteam(ctx, session.user, steamId);
		throw ctx.redirect(webURL(`/account?steam=${outcome}`));
	}

	await signInSteamUser(ctx, steamId);
	if (stateVerification.value.startsWith(RUN_STATE)) {
		const run = stateVerification.value.slice(RUN_STATE.length);
		throw ctx.redirect(webURL(`/match?runId=${run}`));
	}
	throw ctx.redirect(webURL("/?steam=connected"));
}

/** Connecting Steam adds a way in. An account with two-step sign-in confirms
 *  it first, once per trip to Steam; every other account goes straight on. */
async function mayConnectSteam(
	ctx: GenericEndpointContext,
	{ session, user }: { session: { id: string }; user: { id: string } }
): Promise<boolean> {
	return (
		!(await isTwoStep(ctx, user.id)) ||
		(await takeConfirmation(
			ctx,
			session.id,
			confirmActions.methods,
			Date.now()
		))
	);
}

/** Where a Steam answer lands when its state is gone: too late, sent twice,
 *  or a newer trip was started in this browser. */
async function expiredPath(ctx: SteamCallbackContext): Promise<string> {
	const session = await getSessionFromCtx(ctx);
	if (!session) {
		return "/account?steam=expired";
	}
	if (!ctx.query.state.startsWith(LINK_TRIP)) {
		// Steam sent its answer again after this browser already signed in:
		// nothing is wrong.
		return "/";
	}
	const { steam } = await readSignInMethods(ctx, session.user.id);
	const isConnected =
		steam !== null &&
		ctx.query["openid.claimed_id"].endsWith(`/${steam.accountId}`);
	return `/account?steam=${isConnected ? "already" : "expired"}`;
}

export function steamOpenId() {
	return {
		endpoints: {
			addEmail,
			startSteam: createAuthEndpoint(
				"/steam",
				{ method: "GET", query: startSteamQuerySchema },
				async (ctx) => {
					// `?link=1` connects Steam to the account that is signed in.
					// The state remembers which account asked, so the answer
					// from Steam can only ever land on that one.
					// `?run=` comes back to that run's report.
					let value = ctx.query.run
						? `${RUN_STATE}${ctx.query.run}`
						: "pending";
					if (ctx.query.link) {
						const session = await getSessionFromCtx(ctx);
						if (!session) {
							throw ctx.redirect(webURL("/login"));
						}
						if (!(await mayConnectSteam(ctx, session))) {
							throw ctx.redirect(webURL("/account?steam=confirm"));
						}
						value = `${LINK_STATE}${session.user.id}`;
					}
					const state = `${ctx.query.link ? LINK_TRIP : ""}${crypto.randomUUID()}`;
					await ctx.context.internalAdapter.createVerificationValue({
						expiresAt: new Date(Date.now() + 600_000),
						identifier: `renown:steam:${state}`,
						value,
					});
					const callbackURL = new URL(
						"/api/auth/steam/callback",
						ctx.context.baseURL
					);
					callbackURL.searchParams.set("state", state);
					const authURL = new URL(STEAM_OPENID_URL);
					authURL.searchParams.set(
						"openid.ns",
						"http://specs.openid.net/auth/2.0"
					);
					authURL.searchParams.set("openid.mode", "checkid_setup");
					authURL.searchParams.set(
						"openid.identity",
						"http://specs.openid.net/auth/2.0/identifier_select"
					);
					authURL.searchParams.set(
						"openid.claimed_id",
						"http://specs.openid.net/auth/2.0/identifier_select"
					);
					authURL.searchParams.set("openid.return_to", callbackURL.toString());
					authURL.searchParams.set(
						"openid.realm",
						new URL(ctx.context.baseURL).origin
					);
					setStateCookie(ctx, state, 600);
					throw ctx.redirect(authURL.toString());
				}
			),
			steamCallback: createAuthEndpoint(
				"/steam/callback",
				{ method: "GET" },
				async (request) => {
					const ctx = withSteamAnswer(request);
					try {
						return await finishSteamSignIn(ctx);
					} catch (error) {
						// A failed round trip lands back on the site with plain
						// words and the way on, never on a bare error page.
						const outcome = steamFailureOutcome(error);
						if (!outcome) {
							throw error;
						}
						if (outcome === "expired") {
							throw ctx.redirect(webURL(await expiredPath(ctx)));
						}
						throw ctx.redirect(webURL(`/account?steam=${outcome}`));
					}
				}
			),
			// The in-game MOTD window's sign-in (steam-motd.ts).
			...steamMotdEndpoints(),
		},
		hooks: {
			before: [
				{
					// A Steam-only account's stand-in address is not a mailbox,
					// so nobody can sign up with one.
					handler: createAuthMiddleware(async (ctx) => {
						const email: unknown = ctx.body?.email;
						if (typeof email === "string" && isSteamStandInEmail(email)) {
							throw APIError.fromStatus("BAD_REQUEST", {
								message: "That address cannot be used",
							});
						}
					}),
					matcher: (ctx: { path?: string }) => ctx.path === "/sign-up/email",
				},
			],
		},
		id: "renown-steam-openid",
		// Adding an email checks another account's password, so guesses are
		// held to a handful a minute.
		rateLimit: [
			{
				max: 5,
				pathMatcher: (path: string) => path === ADD_EMAIL_PATH,
				window: 60,
			},
		],
		version: "0.1.0",
	};
}
