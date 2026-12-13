import { client } from "@renown/db";
import { env } from "@renown/env/server";
import type { GenericEndpointContext } from "better-auth";
import {
	APIError,
	createAuthEndpoint,
	createAuthMiddleware,
	getSessionFromCtx,
} from "better-auth/api";
import { z } from "zod";

import { ADD_EMAIL_PATH, addEmail } from "./add-email";
import { linkSteam } from "./steam-link";
import {
	invalidSteamResponse,
	motdDestination,
	motdTicketQuerySchema,
	STEAM_OPENID_URL,
	STEAM_STATE_COOKIE,
	STEAM_STATE_EXPIRED,
	steamFailureOutcome,
	steamQuerySchema,
	verifySteamResponse,
} from "./steam-openid-verify";
import { isSteamUser } from "./steam-profile";
import {
	findOrCreateSteamUser,
	isSteamStandInEmail,
	startSession,
} from "./steam-user";

/** The state of a sign-in that connects Steam to a signed-in account. */
const LINK_STATE = "link:";
const startSteamQuerySchema = z.object({ link: z.literal("1").optional() });

async function hashMotdTicket(ticket: string): Promise<string> {
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(ticket)
	);
	return Array.from(new Uint8Array(digest), (byte) =>
		byte.toString(16).padStart(2, "0")
	).join("");
}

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

	await startSession(ctx, await findOrCreateSteamUser(ctx, steamId));
	throw ctx.redirect(webURL("/?steam=connected"));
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
					let value = "pending";
					if (ctx.query.link) {
						const session = await getSessionFromCtx(ctx);
						if (!session) {
							throw ctx.redirect(webURL("/login"));
						}
						value = `${LINK_STATE}${session.user.id}`;
					}
					const state = crypto.randomUUID();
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
				{
					method: "GET",
					query: steamQuerySchema,
				},
				async (ctx) => {
					try {
						return await finishSteamSignIn(ctx);
					} catch (error) {
						// A failed round trip lands back on the site with plain
						// words and a Steam button, never on a bare error page.
						const outcome = steamFailureOutcome(error);
						if (!outcome) {
							throw error;
						}
						// Steam sent its answer again after this browser
						// already signed in: nothing is wrong.
						if (outcome === "expired" && (await getSessionFromCtx(ctx))) {
							throw ctx.redirect(webURL("/"));
						}
						throw ctx.redirect(webURL(`/account?steam=${outcome}`));
					}
				}
			),
			steamMotd: createAuthEndpoint(
				"/steam/motd",
				{
					method: "GET",
					query: motdTicketQuerySchema,
				},
				async (ctx) => {
					const ticketRecord = await client
						.collection("renown_motd_tickets")
						.findOneAndDelete({
							expiresAt: { $gt: new Date() },
							tokenHash: await hashMotdTicket(ctx.query.ticket),
						});
					if (!ticketRecord || typeof ticketRecord.steamId !== "string") {
						invalidSteamResponse("MOTD sign-in ticket expired");
					}

					await startSession(
						ctx,
						await findOrCreateSteamUser(ctx, ticketRecord.steamId)
					);
					throw ctx.redirect(webURL(motdDestination(ticketRecord)));
				}
			),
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
