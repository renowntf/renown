// Connecting Steam to the account that is signed in. Steam has just
// confirmed the Steam ID, and the session proves the account, so one person
// holds both.

import type { GenericEndpointContext } from "better-auth";

import {
	accountDataHandler,
	isBanned,
	isTwoStep,
	joinAccounts,
	readSignInMethods,
} from "./account-join";
import type { SteamUser } from "./steam-profile";
import {
	findSteamOwner,
	refreshSteamProfile,
	startSession,
} from "./steam-user";

/**
 * How connecting Steam ended; the account page words each one.
 * - `connected`: the account can now sign in with Steam.
 * - `already`: this Steam account was connected before.
 * - `joined`: the Steam ID had an account of its own; the two are now one.
 * - `other-steam`: the account is connected to a different Steam account.
 * - `taken`: the Steam ID belongs to an account that cannot be joined.
 */
export type SteamLinkOutcome =
	| "already"
	| "connected"
	| "joined"
	| "other-steam"
	| "taken";

export async function linkSteam(
	ctx: GenericEndpointContext,
	current: SteamUser,
	steamId: string
): Promise<SteamLinkOutcome> {
	const mine = await readSignInMethods(ctx, current.id);
	if (mine.steam) {
		return mine.steam.accountId === steamId ? "already" : "other-steam";
	}

	const owner = await findSteamOwner(ctx, steamId);
	if (owner) {
		// The merc signed in with Steam before, which made an account of its
		// own. It stays, and the email account moves into it.
		const theirs = await readSignInMethods(ctx, owner.id);
		if (
			theirs.credential ||
			isBanned(owner) ||
			// Steam alone must not put a new email on a guarded account.
			(await isTwoStep(ctx, owner.id))
		) {
			return "taken";
		}
		const joined = await joinAccounts(ctx, {
			from: current,
			into: owner,
			steamId,
		});
		await startSession(ctx, await refreshSteamProfile(ctx, joined, steamId));
		return "joined";
	}

	// A Steam row whose account is gone would catch every later sign-in.
	const orphan = await ctx.context.internalAdapter.findAccountByProviderId(
		steamId,
		"steam"
	);
	if (orphan) {
		await ctx.context.internalAdapter.deleteAccount(orphan.id);
	}
	// First, so the account never has the Steam ID without its ban.
	await accountDataHandler()?.carryBan({ steamId, userId: current.id });
	await ctx.context.internalAdapter.linkAccount({
		accountId: steamId,
		providerId: "steam",
		userId: current.id,
	});
	await refreshSteamProfile(ctx, current, steamId);
	try {
		await accountDataHandler()?.steamLinked({ steamId, userId: current.id });
	} catch (error) {
		// Steam is connected; the records pick the Steam ID up on the next
		// visit of the enlist page.
		ctx.context.logger.error("Could not note a connected Steam ID", error);
	}
	return "connected";
}
