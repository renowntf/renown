// The account and security mail Better Auth's hooks send, through useSend
// (@renown/emails). They follow the ways in the site really has:
// - email and password: confirm the address (after sign-up, after an email
//   was added to a Steam account, and on request), reset the password, and a
//   notice once it was reset;
// - Steam, passkeys and authenticator codes send no mail of their own.
// While mail is off (emailProviderFromEnv) there are no hooks at all: nothing
// is sent, and Better Auth refuses a reset or a confirmation as switched off.
//
// A send runs in the background and never fails the request. The provider
// tries again only under the same idempotency key, so a retry cannot arrive
// twice, and it logs the template and the domain, never the address or link.

import {
	type AccountEmailContext,
	type RenderedEmail,
	renderPasswordChanged,
	renderPasswordReset,
	renderVerifyEmail,
} from "@renown/emails";
import {
	type EmailProvider,
	emailKey,
	hashForKey,
	isPlaceholderAddress,
	sendInBackground,
} from "@renown/emails/send";
import type { BetterAuthOptions, GenericEndpointContext } from "better-auth";
import { createEmailVerificationToken } from "better-auth/api";

/** How long a confirm link and a reset link work. */
const LINK_MINUTES = 60;

/** Where the links of the mails lead on the site. */
export const EMAIL_CONFIRMED_PATH = "/account?confirmed=1";
export const NEW_PASSWORD_PATH = "/login/reset";

type MailHooks = Required<
	Pick<BetterAuthOptions, "emailAndPassword" | "emailVerification">
>;

export interface AccountMails {
	emailAndPassword: Pick<
		MailHooks["emailAndPassword"],
		| "onPasswordReset"
		| "resetPasswordTokenExpiresIn"
		| "revokeSessionsOnPasswordReset"
		| "sendResetPassword"
	>;
	emailVerification: Pick<
		MailHooks["emailVerification"],
		"expiresIn" | "sendOnSignUp" | "sendVerificationEmail"
	>;
}

type Reader = { email: string; id: string; name: string };

/** Better Auth's link, always coming back to the site and never elsewhere. */
function backToSite(url: string, siteUrl: string, path: string): string {
	const link = new URL(url);
	link.searchParams.set("callbackURL", new URL(path, siteUrl).toString());
	return link.toString();
}

/** The mail hooks for Better Auth, or null while the site sends no mail. */
export function accountMails(
	provider: EmailProvider,
	siteUrl: string
): AccountMails | null {
	if (!provider.configured) {
		return null;
	}

	/** Starts one mail. A template that breaks is logged, never thrown. */
	function mail(
		user: Reader,
		template: string,
		idempotencyKey: string,
		render: (ctx: AccountEmailContext) => RenderedEmail
	): Promise<void> {
		if (isPlaceholderAddress(user.email)) {
			return Promise.resolve();
		}
		try {
			const { html, subject, text } = render({
				recipientName: user.name,
				siteUrl,
			});
			sendInBackground(provider, {
				html,
				idempotencyKey,
				subject,
				template,
				text,
				to: user.email,
			});
		} catch {
			// The error could quote the address, so only the template is named.
			console.warn("[email] account mail could not be built", { template });
		}
		return Promise.resolve();
	}

	return {
		emailAndPassword: {
			onPasswordReset: ({ user }) => {
				const changedAt = new Date();
				return mail(
					user,
					"password-changed",
					emailKey("password-changed", user.id, changedAt.toISOString()),
					(ctx) => renderPasswordChanged({ changedAt }, ctx)
				);
			},
			resetPasswordTokenExpiresIn: LINK_MINUTES * 60,
			// A new password signs every device out: whoever had the old one too.
			revokeSessionsOnPasswordReset: true,
			sendResetPassword: ({ token, url, user }) =>
				mail(
					user,
					"password-reset",
					emailKey("password-reset", user.id, hashForKey(token)),
					(ctx) =>
						renderPasswordReset(
							{
								expiresInMinutes: LINK_MINUTES,
								resetUrl: backToSite(url, siteUrl, NEW_PASSWORD_PATH),
							},
							ctx
						)
				),
		},
		emailVerification: {
			expiresIn: LINK_MINUTES * 60,
			// Signing in never waits for it: an address only has to be confirmed
			// for the mail a player chooses to get.
			sendOnSignUp: true,
			sendVerificationEmail: ({ token, url, user }) =>
				mail(
					user,
					"verify-email",
					emailKey("verify-email", user.id, hashForKey(token)),
					(ctx) =>
						renderVerifyEmail(
							{
								email: user.email,
								expiresInMinutes: LINK_MINUTES,
								verifyUrl: backToSite(url, siteUrl, EMAIL_CONFIRMED_PATH),
							},
							ctx
						)
				),
		},
	};
}

/**
 * Sends the confirm mail for an address an account just got, as a sign-up
 * does. It never fails the request that added the address.
 */
export async function confirmNewAddress(
	ctx: GenericEndpointContext,
	user: Parameters<
		NonNullable<MailHooks["emailVerification"]["sendVerificationEmail"]>
	>[0]["user"]
): Promise<void> {
	const hooks = ctx.context.options.emailVerification;
	if (!hooks?.sendVerificationEmail || user.emailVerified) {
		return;
	}
	try {
		const token = await createEmailVerificationToken(
			ctx.context.secret,
			user.email,
			undefined,
			hooks.expiresIn
		);
		const url = `${ctx.context.baseURL}/verify-email?token=${token}`;
		await hooks.sendVerificationEmail({ token, url, user }, ctx.request);
	} catch {
		ctx.context.logger.error("The confirm mail of a new address was not sent");
	}
}
