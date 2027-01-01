// The site account of a Steam ID: found, or made on the first sign-in. Every
// Steam sign-in (the website's and the in-game MOTD ticket) goes through here.

import type { GenericEndpointContext } from "better-auth";
import { APIError } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";

import { accountDataHandler } from "./account-join";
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
	| "createAccount"
	| "createUser"
	| "deleteUser"
	| "findAccountByProviderId"
	| "findUserByEmail"
	| "findUserById"
>;

/** Mongo's duplicate key error: a unique index refused the row. */
const DUPLICATE_KEY = 11000;
/** How often, and how far apart, a refused sign-in looks for the account
 *  another sign-in is making at the same moment. */
const OWNER_TRIES = 10;
const OWNER_WAIT_MS = 100;

/** True when the database refused a row for a unique index (the account's
 *  Steam ID or the user's address), however Better Auth wrapped the error. */
export function isDuplicateKey(error: unknown): boolean {
	let current: unknown = error;
	for (let depth = 0; depth < 4 && current; depth += 1) {
		if (typeof current !== "object") {
			return false;
		}
		if ("code" in current && current.code === DUPLICATE_KEY) {
			return true;
		}
		if (current instanceof Error && current.message.includes("E11000")) {
			return true;
		}
		current = "cause" in current ? current.cause : undefined;
	}
	return false;
}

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

/**
 * Signs the browser in as the account of a Steam ID, made when this is its
 * first sign-in. Only a new account waits for Steam, which gives its name. An
 * account that is there signs in with the name and picture it has, and gets
 * the ones of today behind the answer. If that fails, or the API stops before
 * it is done, the next sign-in does it. `from` "game": the game's own window.
 */
export async function signInSteamUser(
	ctx: GenericEndpointContext,
	steamId: string,
	from?: "game"
): Promise<void> {
	const existing = await findSteamOwner(ctx, steamId);
	if (!existing) {
		await startSession(
			ctx,
			await createSteamUser(ctx.context.internalAdapter, steamId),
			from
		);
		return;
	}
	await startSession(ctx, existing, from);
	refreshSteamProfile(ctx, existing, steamId).catch(() => {
		ctx.context.logger.warn("A Steam profile was not refreshed at sign-in");
	});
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

// A merc's first join makes their account twice at about the same moment: the
// API registers them in the background (registerSteamPlayer) while the join
// window signs them in (signInSteamUser). The database keeps one: the
// account's Steam ID and the user's address are unique indexes
// (apps/server/src/account-indexes.ts). A refused maker returns the account
// the other one made, and removes any user it made itself.

async function createSteamUser(
	accounts: SteamAccounts,
	steamId: string
): Promise<SteamUser> {
	const steamProfile = await fetchSteamProfile(steamId);
	// The Steam profile read takes a while; the other maker may be done.
	const madeMeanwhile = await findSteamOwnerIn(accounts, steamId);
	if (madeMeanwhile) {
		return madeMeanwhile;
	}
	let createdUser: unknown;
	try {
		createdUser = await accounts.createUser({
			email: steamStandInEmail(steamId),
			emailVerified: true,
			name: steamProfile?.name ?? `Steam ${steamId.slice(-6)}`,
			...(steamProfile?.image ? { image: steamProfile.image } : {}),
		});
	} catch (error) {
		if (!isDuplicateKey(error)) {
			throw error;
		}
		// The address is taken: the other maker has its user and is making
		// its account, or a maker stopped between the two.
		return await takeOverStandInUser(accounts, steamId, error);
	}
	if (!isSteamUser(createdUser)) {
		throw APIError.fromStatus("INTERNAL_SERVER_ERROR", {
			message: "Could not create a Steam user",
			status: 500,
		});
	}
	await carryBan(steamId, createdUser.id);
	try {
		await addSteamAccount(accounts, steamId, createdUser.id);
	} catch (error) {
		// Another user already has this Steam ID (one that changed its
		// address, so the address index let this user in).
		const owner = isDuplicateKey(error)
			? await findSteamOwnerIn(accounts, steamId)
			: null;
		if (!owner) {
			throw error;
		}
		// A slow maker: the other one took this user over and added the
		// account already, so this user is the owner and must stay.
		if (owner.id === createdUser.id) {
			return createdUser;
		}
		await accounts.deleteUser(createdUser.id);
		return owner;
	}
	return createdUser;
}

/**
 * Puts a ban of the Steam ID on every server on its new account. When this
 * fails the sign-in fails before the account row, and the next one goes
 * through takeOverStandInUser and tries again.
 */
async function carryBan(steamId: string, userId: string): Promise<void> {
	await accountDataHandler()?.carryBan({ steamId, userId });
}

async function addSteamAccount(
	accounts: SteamAccounts,
	steamId: string,
	userId: string
): Promise<void> {
	await accounts.createAccount({
		accountId: steamId,
		createdAt: new Date(),
		providerId: "steam",
		updatedAt: new Date(),
		userId,
	});
}

/** The owner of a Steam ID once the maker that holds it has made it. */
async function waitForSteamOwner(
	accounts: SteamAccounts,
	steamId: string
): Promise<SteamUser | null> {
	for (let attempt = 0; attempt < OWNER_TRIES; attempt += 1) {
		const owner = await findSteamOwnerIn(accounts, steamId);
		if (owner) {
			return owner;
		}
		await new Promise((resolve) => setTimeout(resolve, OWNER_WAIT_MS));
	}
	return null;
}

/**
 * The user with this Steam ID's stand-in address: the account the other maker
 * finished, or, when a maker stopped before the account row, that user with
 * its account added now.
 */
async function takeOverStandInUser(
	accounts: SteamAccounts,
	steamId: string,
	refused: unknown
): Promise<SteamUser> {
	const owner = await waitForSteamOwner(accounts, steamId);
	if (owner) {
		return owner;
	}
	const holder = await accounts.findUserByEmail(steamStandInEmail(steamId));
	if (!(holder && isSteamUser(holder.user))) {
		throw refused;
	}
	await carryBan(steamId, holder.user.id);
	try {
		await addSteamAccount(accounts, steamId, holder.user.id);
	} catch (error) {
		const raced = isDuplicateKey(error)
			? await findSteamOwnerIn(accounts, steamId)
			: null;
		if (!raced) {
			throw error;
		}
		return raced;
	}
	return holder.user;
}

/** Signs the browser in as this account. */
export async function startSession(
	ctx: GenericEndpointContext,
	user: SteamUser,
	from?: "game"
): Promise<void> {
	const session = await ctx.context.internalAdapter.createSession(
		user.id,
		false,
		from === "game" ? { inGame: true } : undefined
	);
	if (!session) {
		throw APIError.fromStatus("INTERNAL_SERVER_ERROR", {
			message: "Could not create a session",
			status: 500,
		});
	}
	await setSessionCookie(ctx, { session, user });
}
