import { client } from "@renown/db";
import { env } from "@renown/env/server";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { z } from "zod";

const STEAM_OPENID_URL = "https://steamcommunity.com/openid/login";
const STEAM_STATE_COOKIE = "renown-steam-state";
const motdTicketQuerySchema = z
	.object({
		ticket: z.string().regex(/^[A-Za-z0-9-]{32,128}$/),
	})
	.strict();
const steamQuerySchema = z
	.object({
		"openid.assoc_handle": z.string().max(128),
		"openid.claimed_id": z.string().url().max(256),
		"openid.identity": z.string().url().max(256),
		"openid.mode": z.string().max(32),
		"openid.ns": z.string().url().max(256),
		"openid.op_endpoint": z.string().url().max(256),
		"openid.response_nonce": z.string().max(128),
		"openid.return_to": z.string().url().max(512),
		"openid.sig": z.string().max(256),
		"openid.signed": z.string().max(512),
		state: z.string().min(16).max(128),
	})
	.catchall(z.string().max(512));

const OPENID_FIELDS = [
	"openid.ns",
	"openid.mode",
	"openid.op_endpoint",
	"openid.return_to",
	"openid.response_nonce",
	"openid.assoc_handle",
	"openid.signed",
	"openid.sig",
	"openid.identity",
	"openid.claimed_id",
] as const;

function invalidSteamResponse(message: string): never {
	throw APIError.fromStatus("UNAUTHORIZED", { message, status: 401 });
}

type SteamUser = {
	id: string;
	createdAt: Date;
	updatedAt: Date;
	email: string;
	emailVerified: boolean;
	name: string;
	image?: string | null;
};

function hasUserId(value: unknown): value is { userId: string } {
	return (
		typeof value === "object" &&
		value !== null &&
		"userId" in value &&
		typeof value.userId === "string"
	);
}

function isSteamUser(value: unknown): value is SteamUser {
	return (
		typeof value === "object" &&
		value !== null &&
		"id" in value &&
		typeof value.id === "string" &&
		"createdAt" in value &&
		value.createdAt instanceof Date &&
		"updatedAt" in value &&
		value.updatedAt instanceof Date &&
		"email" in value &&
		typeof value.email === "string" &&
		"emailVerified" in value &&
		typeof value.emailVerified === "boolean" &&
		"name" in value &&
		typeof value.name === "string"
	);
}

async function hashMotdTicket(ticket: string): Promise<string> {
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(ticket)
	);
	return Array.from(new Uint8Array(digest), (byte) =>
		byte.toString(16).padStart(2, "0")
	).join("");
}

async function verifySteamResponse(
	query: z.infer<typeof steamQuerySchema>
): Promise<string> {
	const claimedMatch =
		/^https:\/\/steamcommunity\.com\/openid\/id\/(\d+)$/.exec(
			query["openid.claimed_id"]
		);
	const steamId = claimedMatch?.[1];
	if (!steamId) {
		invalidSteamResponse("Steam identity is invalid");
	}

	const verificationParams = new URLSearchParams();
	for (const field of OPENID_FIELDS) {
		if (field === "openid.mode") {
			verificationParams.set(field, "check_authentication");
			continue;
		}
		const value = query[field];
		if (value) {
			verificationParams.set(field, value);
		}
	}

	const response = await fetch(STEAM_OPENID_URL, {
		body: verificationParams,
		headers: { "content-type": "application/x-www-form-urlencoded" },
		method: "POST",
	});
	if (!response.ok) {
		invalidSteamResponse("Steam verification is unavailable");
	}
	const verificationBody = await response.text();
	if (!/^is_valid:true$/m.test(verificationBody)) {
		invalidSteamResponse("Steam verification failed");
	}
	return steamId;
}

export function steamOpenId() {
	return {
		endpoints: {
			startSteam: createAuthEndpoint(
				"/steam",
				{ method: "GET" },
				async (ctx) => {
					const state = crypto.randomUUID();
					await ctx.context.internalAdapter.createVerificationValue({
						expiresAt: new Date(Date.now() + 600_000),
						identifier: `renown:steam:${state}`,
						value: "pending",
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
					ctx.setCookie(STEAM_STATE_COOKIE, state, {
						httpOnly: true,
						maxAge: 600,
						path: "/api/auth",
						sameSite: "lax",
						secure: new URL(ctx.context.baseURL).protocol === "https:",
					});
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
					const stateCookie = ctx.getCookie(STEAM_STATE_COOKIE);
					const stateVerification =
						await ctx.context.internalAdapter.consumeVerificationValue(
							`renown:steam:${ctx.query.state}`
						);
					if (
						!stateCookie ||
						stateCookie !== ctx.query.state ||
						!stateVerification
					) {
						invalidSteamResponse("Steam sign-in state expired");
					}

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
						"sig",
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
						invalidSteamResponse(
							"Steam callback did not match the sign-in request"
						);
					}

					const steamId = await verifySteamResponse(ctx.query);
					const existingAccount = await ctx.context.adapter.findOne({
						model: "account",
						where: [
							{ field: "providerId", operator: "eq", value: "steam" },
							{ field: "accountId", operator: "eq", value: steamId },
						],
					});
					let user: SteamUser | null = null;
					if (existingAccount && hasUserId(existingAccount)) {
						const candidate = await ctx.context.adapter.findOne({
							model: "user",
							where: [
								{ field: "id", operator: "eq", value: existingAccount.userId },
							],
						});
						if (candidate) {
							if (!isSteamUser(candidate)) {
								invalidSteamResponse("Steam account data is invalid");
							}
							user = candidate;
						}
					}

					if (!user) {
						const createdUser = await ctx.context.internalAdapter.createUser({
							email: `steam-${steamId}@users.renown.tf`,
							emailVerified: true,
							name: `Steam ${steamId.slice(-6)}`,
						});
						if (!isSteamUser(createdUser)) {
							throw APIError.fromStatus("INTERNAL_SERVER_ERROR", {
								message: "Could not create a Steam user",
								status: 500,
							});
						}
						user = createdUser;
						await ctx.context.internalAdapter.createAccount({
							accountId: steamId,
							createdAt: new Date(),
							providerId: "steam",
							updatedAt: new Date(),
							userId: user.id,
						});
					}

					const session = await ctx.context.internalAdapter.createSession(
						user.id
					);
					if (!session) {
						throw APIError.fromStatus("INTERNAL_SERVER_ERROR", {
							message: "Could not create a session",
							status: 500,
						});
					}
					await setSessionCookie(ctx, { session, user });
					ctx.setCookie(STEAM_STATE_COOKIE, "", {
						httpOnly: true,
						maxAge: 0,
						path: "/api/auth",
						sameSite: "lax",
						secure: new URL(ctx.context.baseURL).protocol === "https:",
					});
					throw ctx.redirect(
						new URL("/dashboard?steam=connected", env.RENOWN_WEB_URL).toString()
					);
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

					const steamId = ticketRecord.steamId;
					const existingAccount = await ctx.context.adapter.findOne({
						model: "account",
						where: [
							{ field: "providerId", operator: "eq", value: "steam" },
							{ field: "accountId", operator: "eq", value: steamId },
						],
					});
					let user: SteamUser | null = null;
					if (existingAccount && hasUserId(existingAccount)) {
						const candidate = await ctx.context.adapter.findOne({
							model: "user",
							where: [
								{ field: "id", operator: "eq", value: existingAccount.userId },
							],
						});
						if (candidate) {
							if (!isSteamUser(candidate)) {
								invalidSteamResponse("Steam account data is invalid");
							}
							user = candidate;
						}
					}
					if (!user) {
						const createdUser = await ctx.context.internalAdapter.createUser({
							email: `steam-${steamId}@users.renown.tf`,
							emailVerified: true,
							name: `Steam ${steamId.slice(-6)}`,
						});
						if (!isSteamUser(createdUser)) {
							throw APIError.fromStatus("INTERNAL_SERVER_ERROR", {
								message: "Could not create a Steam user",
								status: 500,
							});
						}
						user = createdUser;
						await ctx.context.internalAdapter.createAccount({
							accountId: steamId,
							createdAt: new Date(),
							providerId: "steam",
							updatedAt: new Date(),
							userId: user.id,
						});
					}
					const session = await ctx.context.internalAdapter.createSession(
						user.id
					);
					if (!session) {
						throw APIError.fromStatus("INTERNAL_SERVER_ERROR", {
							message: "Could not create a session",
							status: 500,
						});
					}
					await setSessionCookie(ctx, { session, user });
					throw ctx.redirect(
						new URL("/?steam=connected", env.RENOWN_WEB_URL).toString()
					);
				}
			),
		},
		id: "renown-steam-openid",
		version: "0.1.0",
	};
}
