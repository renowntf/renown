// The site account of a Steam ID: found, or made on the first sign-in. Every
// Steam sign-in (the website's and the in-game MOTD ticket) goes through here.

import type { GenericEndpointContext } from "better-auth";
import { APIError } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";

import { invalidSteamResponse } from "./steam-openid-verify";
import {
	fetchSteamProfile,
	getSteamProfileUpdates,
	hasUserId,
	isSteamUser,
	type SteamUser,
} from "./steam-profile";

/** A Steam-only account has no mailbox; this address stands in for one. */
const STAND_IN_EMAIL = /^steam-\d+@renown\.tf$/i;

export function steamStandInEmail(steamId: string): string {
	return `steam-${steamId}@renown.tf`;
}

/** True for the made-up address of a Steam-only account. */
export function isSteamStandInEmail(email: string): boolean {
	return STAND_IN_EMAIL.test(email.trim());
}

/** The parts of Better Auth's accounts a Steam account is found and made with. */
export type SteamAccounts = Pick<
	GenericEndpointContext["context"]["internalAdapter"],
	"createAccount" | "createUser" | "findAccountByProviderId" | "findUserById"
>;

/** The account a Steam ID signs in to, or null when no account has it. */
export async function findSteamOwner(
	ctx: GenericEndpointContext,
	steamId: string
): Promise<SteamUser | null> {
	return await findSteamOwnerIn(ctx.context.internalAdapter, steamId);
}

async function findSteamOwnerIn(
	accounts: SteamAccounts,
	steamId: string
): Promise<SteamUser | null> {
	const account = await accounts.findAccountByProviderId(steamId, "steam");
	if (!(account && hasUserId(account))) {
		return null;
	}
	const candidate = await accounts.findUserById(account.userId);
	if (!candidate) {
		return null;
	}
	if (!isSteamUser(candidate)) {
		invalidSteamResponse("Steam account data is invalid");
	}
	return candidate;
}

/** Gives the account the name and picture its Steam profile has now. */
export async function refreshSteamProfile(
	ctx: GenericEndpointContext,
	user: SteamUser,
	steamId: string
): Promise<SteamUser> {
	const steamProfile = await fetchSteamProfile(steamId);
	if (!steamProfile) {
		return user;
	}
	const updates = getSteamProfileUpdates(user, steamProfile);
	if (Object.keys(updates).length === 0) {
		return user;
	}
	const updatedUser = await ctx.context.internalAdapter.updateUser(
		user.id,
		updates
	);
	if (!isSteamUser(updatedUser)) {
		invalidSteamResponse("Steam account data is invalid");
	}
	return updatedUser;
}

/** The account of a Steam ID, made when this is its first sign-in. */
export async function findOrCreateSteamUser(
	ctx: GenericEndpointContext,
	steamId: string
): Promise<SteamUser> {
	const existing = await findSteamOwner(ctx, steamId);
	if (existing) {
		return refreshSteamProfile(ctx, existing, steamId);
	}
	return await createSteamUser(ctx.context.internalAdapter, steamId);
}

/**
 * A merc who joined a Renown game server: the account their first Steam
 * sign-in would make, made now and without signing anyone in. Signing in on
 * renown.tf later finds it, and an email account that connects this Steam ID
 * moves into it (steam-link.ts).
 */
export async function registerSteamPlayer(
	accounts: SteamAccounts,
	steamId: string
): Promise<{ created: boolean; user: SteamUser }> {
	const existing = await findSteamOwnerIn(accounts, steamId);
	if (existing) {
		return { created: false, user: existing };
	}
	return { created: true, user: await createSteamUser(accounts, steamId) };
}

async function createSteamUser(
	accounts: SteamAccounts,
	steamId: string
): Promise<SteamUser> {
	const steamProfile = await fetchSteamProfile(steamId);
	const createdUser = await accounts.createUser({
		email: steamStandInEmail(steamId),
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
	await accounts.createAccount({
		accountId: steamId,
		createdAt: new Date(),
		providerId: "steam",
		updatedAt: new Date(),
		userId: createdUser.id,
	});
	return createdUser;
}

/** Signs the browser in as this account. */
export async function startSession(
	ctx: GenericEndpointContext,
	user: SteamUser
): Promise<void> {
	const session = await ctx.context.internalAdapter.createSession(user.id);
	if (!session) {
		throw APIError.fromStatus("INTERNAL_SERVER_ERROR", {
			message: "Could not create a session",
			status: 500,
		});
	}
	await setSessionCookie(ctx, { session, user });
}
