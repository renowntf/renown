// One person, one account: joins an email-only account and a Steam account
// that turn out to belong to the same person. The Steam account always stays,
// because a merc's game records hang on it; the email account's sign-in and
// its few own records move over, and then it is removed.

import { hasSecondStep, isBannedNow } from "@renown/game-data";
import type { GenericEndpointContext } from "better-auth";
import { APIError } from "better-auth/api";

import { moveMethods, readMethods } from "./second-step-store";
import { isSteamUser, type SteamUser } from "./steam-profile";

/** What the API keeps per site account outside of the sign-in tables. */
export type AccountDataHandler = {
	/**
	 * A ban of a Steam ID on every server also bans the site account that gets
	 * that Steam ID, and signs it out. Does nothing without such a ban. Called
	 * before the account has the Steam ID, so an account never has it without
	 * its ban.
	 */
	carryBan(input: { steamId: string; userId: string }): Promise<void>;
	/**
	 * Moves the records of one account to another. It must be safe to run
	 * twice, because a join that stopped half way is started again.
	 */
	join(input: {
		fromUserId: string;
		intoUserId: string;
		steamId: string;
	}): Promise<void>;
	/** An account connected Steam; its records learn the Steam ID. */
	steamLinked(input: { steamId: string; userId: string }): Promise<void>;
};

let dataHandler: AccountDataHandler | null = null;

/** The API registers how its records follow a join. Null removes it. */
export function setAccountDataHandler(handler: AccountDataHandler | null) {
	dataHandler = handler;
}

export function accountDataHandler(): AccountDataHandler | null {
	return dataHandler;
}

type SignInAccount = {
	accountId: string;
	id: string;
	password?: string | null;
	providerId: string;
};

export type SignInMethods = {
	credential: SignInAccount | null;
	steam: SignInAccount | null;
};

/** The ways one account can sign in. */
export async function readSignInMethods(
	ctx: GenericEndpointContext,
	userId: string
): Promise<SignInMethods> {
	const accounts = await ctx.context.internalAdapter.findAccounts(userId);
	return {
		credential:
			accounts.find((account) => account.providerId === "credential") ?? null,
		steam: accounts.find((account) => account.providerId === "steam") ?? null,
	};
}

/** True while an admin's ban on the account stands. */
export function isBanned(user: unknown): boolean {
	return isBannedNow(user, Date.now());
}

/** Whether the account has two-step sign-in. A join never goes around it. */
export async function isTwoStep(
	ctx: GenericEndpointContext,
	userId: string
): Promise<boolean> {
	return (
		ctx.context.hasPlugin("two-factor") &&
		ctx.context.hasPlugin("passkey") &&
		hasSecondStep(await readMethods(ctx, userId))
	);
}

const ROLE_RANK: Readonly<Record<string, number>> = { admin: 2, mod: 1 };

function readRole(user: unknown): string | undefined {
	return typeof user === "object" &&
		user !== null &&
		"role" in user &&
		typeof user.role === "string"
		? user.role
		: undefined;
}

/** The role to keep when it outranks the one the staying account has. */
function higherRole(from: unknown, into: unknown): string | undefined {
	const fromRole = readRole(from);
	const fromRank = ROLE_RANK[fromRole ?? ""] ?? 0;
	const intoRank = ROLE_RANK[readRole(into) ?? ""] ?? 0;
	return fromRank > intoRank ? fromRole : undefined;
}

/** The time zone a merc picked; null for Auto. */
function readTimeZone(user: unknown): string | null {
	return typeof user === "object" &&
		user !== null &&
		"timeZone" in user &&
		typeof user.timeZone === "string"
		? user.timeZone
		: null;
}

function refuseJoin(message: string): never {
	throw APIError.fromStatus("CONFLICT", { message, status: 409 });
}

/**
 * Joins the email-only account `from` into the Steam account `into`. The
 * caller has already seen proof of both: a session or the password for one,
 * and Steam's own answer or a session for the other.
 */
export async function joinAccounts(
	ctx: GenericEndpointContext,
	input: { from: SteamUser; into: SteamUser; steamId: string }
): Promise<SteamUser> {
	const { from, into, steamId } = input;
	if (!dataHandler) {
		throw APIError.fromStatus("SERVICE_UNAVAILABLE", {
			message: "Accounts cannot be joined right now",
			status: 503,
		});
	}
	if (from.id === into.id) {
		refuseJoin("These are the same account");
	}
	const [fromMethods, intoMethods] = await Promise.all([
		readSignInMethods(ctx, from.id),
		readSignInMethods(ctx, into.id),
	]);
	if (
		fromMethods.steam ||
		intoMethods.credential ||
		intoMethods.steam?.accountId !== steamId ||
		isBanned(from) ||
		isBanned(into)
	) {
		refuseJoin("These two accounts cannot be joined");
	}

	await dataHandler.join({
		fromUserId: from.id,
		intoUserId: into.id,
		steamId,
	});

	// Its two-step sign-in guards the joined account from here on.
	const isGuarded = await isTwoStep(ctx, from.id);
	if (isGuarded) {
		await moveMethods(ctx, from.id, into.id);
	}
	const hasApp = isGuarded && (await readMethods(ctx, into.id)).app;

	// The old account goes first, so its address is free for the one that
	// stays. Its user row is removed without the delete hooks: those would
	// also delete its payment customer, and with it the record of what it
	// bought.
	await ctx.context.internalAdapter.deleteUserSessions(from.id);
	await ctx.context.internalAdapter.deleteAccounts(from.id);
	await ctx.context.adapter.delete({
		model: "user",
		where: [{ field: "id", operator: "eq", value: from.id }],
	});

	const role = higherRole(from, into);
	const timeZone = readTimeZone(into) ?? readTimeZone(from);
	const joined = await ctx.context.internalAdapter.updateUser(into.id, {
		email: from.email,
		emailVerified: from.emailVerified,
		...(role ? { role } : {}),
		...(timeZone ? { timeZone } : {}),
		...(hasApp ? { twoFactorEnabled: true } : {}),
	});
	if (!isSteamUser(joined)) {
		throw APIError.fromStatus("INTERNAL_SERVER_ERROR", {
			message: "Could not join the accounts",
			status: 500,
		});
	}
	if (fromMethods.credential?.password) {
		await ctx.context.internalAdapter.linkAccount({
			accountId: into.id,
			password: fromMethods.credential.password,
			providerId: "credential",
			userId: into.id,
		});
	}
	return joined;
}
