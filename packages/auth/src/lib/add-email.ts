// Adds an email and password to an account that signs in with Steam only.
// When the address already has an email-only account, that account's password
// joins the two; without it nothing changes.

import {
	APIError,
	createAuthEndpoint,
	sessionMiddleware,
} from "better-auth/api";
import { z } from "zod";

import {
	isBanned,
	isTwoStep,
	joinAccounts,
	readSignInMethods,
} from "./account-join";
import { confirmNewAddress } from "./account-mails";
import { isSteamUser } from "./steam-profile";
import { isSteamStandInEmail } from "./steam-user";

export const ADD_EMAIL_PATH = "/renown/add-email";

const addEmailBodySchema = z
	.object({
		email: z.email().max(254),
		password: z.string().min(1).max(256),
	})
	.strict();

function refuse(
	status: "BAD_REQUEST" | "CONFLICT" | "FORBIDDEN",
	message: string
): never {
	throw APIError.fromStatus(status, { message });
}

export const addEmail = createAuthEndpoint(
	ADD_EMAIL_PATH,
	{ body: addEmailBodySchema, method: "POST", use: [sessionMiddleware] },
	async (ctx) => {
		const current = ctx.context.session.user;
		if ((ctx.context.session.session as { inGame?: unknown }).inGame) {
			refuse("FORBIDDEN", "Open renown.tf in your browser to add an email");
		}
		const email = ctx.body.email.trim().toLowerCase();
		const { password } = ctx.body;
		const { maxPasswordLength, minPasswordLength } =
			ctx.context.password.config;
		if (!isSteamUser(current)) {
			refuse("BAD_REQUEST", "Sign in again to add an email");
		}
		if (isSteamStandInEmail(email)) {
			refuse("BAD_REQUEST", "That address cannot be used");
		}
		if (password.length < minPasswordLength) {
			refuse(
				"BAD_REQUEST",
				`A password has at least ${minPasswordLength} characters`
			);
		}
		if (password.length > maxPasswordLength) {
			refuse("BAD_REQUEST", "That password is too long");
		}

		const mine = await readSignInMethods(ctx, current.id);
		if (mine.credential) {
			refuse("CONFLICT", "This account already has an email sign-in");
		}
		if (!mine.steam) {
			refuse("BAD_REQUEST", "Sign in with Steam to add an email");
		}

		const found = await ctx.context.internalAdapter.findUserByEmail(email, {
			includeAccounts: true,
		});
		if (!found || found.user.id === current.id) {
			if (current.email !== email) {
				await ctx.context.internalAdapter.updateUser(current.id, {
					email,
					emailVerified: false,
				});
			}
			await ctx.context.internalAdapter.linkAccount({
				accountId: current.id,
				password: await ctx.context.password.hash(password),
				providerId: "credential",
				userId: current.id,
			});
			await confirmNewAddress(ctx, {
				...current,
				email,
				emailVerified: current.email === email && current.emailVerified,
			});
			return ctx.json({ email, joined: false });
		}

		// The address has an account. Only its password proves that it is the
		// same person's.
		const credential = found.accounts.find(
			(account) => account.providerId === "credential"
		);
		const proven = credential?.password
			? await ctx.context.password.verify({
					hash: credential.password,
					password,
				})
			: false;
		if (!proven) {
			refuse(
				"BAD_REQUEST",
				"That email already has a Renown account. Enter that account's password to join it to this one."
			);
		}
		if (found.accounts.some((account) => account.providerId === "steam")) {
			refuse(
				"CONFLICT",
				"That account is connected to a different Steam account, so the two cannot be joined."
			);
		}
		if (isBanned(found.user) || !isSteamUser(found.user)) {
			refuse("FORBIDDEN", "That account cannot be joined");
		}
		if (await isTwoStep(ctx, found.user.id)) {
			refuse(
				"CONFLICT",
				"That account has two-step sign-in. Sign in to it with your email and connect Steam there."
			);
		}
		await joinAccounts(ctx, {
			from: found.user,
			into: current,
			steamId: mine.steam.accountId,
		});
		return ctx.json({ email, joined: true });
	}
);
