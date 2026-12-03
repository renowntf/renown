import { client } from "@renown/db";
import { env } from "@renown/env/server";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import {
	invalidSteamResponse,
	motdDestination,
	motdTicketQuerySchema,
	STEAM_OPENID_URL,
	STEAM_STATE_COOKIE,
	steamQuerySchema,
	verifySteamResponse,
} from "./steam-openid-verify";
import {
	fetchSteamProfile,
	getSteamProfileUpdates,
	hasUserId,
	isSteamUser,
	type SteamUser,
} from "./steam-profile";

async function hashMotdTicket(ticket: string): Promise<string> {
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(ticket)
	);
	return Array.from(new Uint8Array(digest), (byte) =>
		byte.toString(16).padStart(2, "0")
	).join("");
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

					const steamProfile = await fetchSteamProfile(steamId);
					if (user && steamProfile) {
						const updates = getSteamProfileUpdates(user, steamProfile);
						if (Object.keys(updates).length > 0) {
							const updatedUser = await ctx.context.internalAdapter.updateUser(
								user.id,
								updates
							);
							if (!isSteamUser(updatedUser)) {
								invalidSteamResponse("Steam account data is invalid");
							}
							user = updatedUser;
						}
					}

					if (!user) {
						const createdUser = await ctx.context.internalAdapter.createUser({
							email: `steam-${steamId}@renown.tf`,
							emailVerified: true,
							name: steamProfile?.name ?? `Steam ${steamId.slice(-6)}`,
							...(steamProfile?.image ? { image: steamProfile.image } : {}),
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
						new URL("/?steam=connected", env.RENOWN_WEB_URL).toString()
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

					const steamProfile = await fetchSteamProfile(steamId);
					if (user && steamProfile) {
						const updates = getSteamProfileUpdates(user, steamProfile);
						if (Object.keys(updates).length > 0) {
							const updatedUser = await ctx.context.internalAdapter.updateUser(
								user.id,
								updates
							);
							if (!isSteamUser(updatedUser)) {
								invalidSteamResponse("Steam account data is invalid");
							}
							user = updatedUser;
						}
					}

					if (!user) {
						const createdUser = await ctx.context.internalAdapter.createUser({
							email: `steam-${steamId}@renown.tf`,
							emailVerified: true,
							name: steamProfile?.name ?? `Steam ${steamId.slice(-6)}`,
							...(steamProfile?.image ? { image: steamProfile.image } : {}),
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
						new URL(
							motdDestination(ticketRecord),
							env.RENOWN_WEB_URL
						).toString()
					);
				}
			),
		},
		id: "renown-steam-openid",
		version: "0.1.0",
	};
}
