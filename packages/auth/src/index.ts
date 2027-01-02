import { checkout, polar, portal } from "@polar-sh/better-auth";
import { client } from "@renown/db";
import { emailProviderFromEnv } from "@renown/emails/send";
import { env } from "@renown/env/server";
import { MONEY_CHECKOUT_OPEN } from "@renown/game-data";
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { admin } from "better-auth/plugins";

import { accountMails } from "./lib/account-mails";
import { polarClient } from "./lib/payments";
import { secondStepPlugins } from "./lib/second-step";
import {
	linkFailedURL,
	linkProviders,
	socialLinksOnly,
} from "./lib/social-links";
import { steamOpenId } from "./lib/steam-openid";
import { accountFields, USER_FIELDS } from "./lib/user-fields";

export function createAuth() {
	// Null until EMAIL_ENABLED is "true" and the mail settings are usable: no
	// mail, no error.
	const mails = accountMails(
		emailProviderFromEnv({
			EMAIL_ENABLED: env.EMAIL_ENABLED,
			EMAIL_FROM: env.EMAIL_FROM,
			EMAIL_REPLY_TO: env.EMAIL_REPLY_TO,
			USESEND_API_KEY: env.USESEND_API_KEY,
			USESEND_URL: env.USESEND_URL,
		}),
		env.RENOWN_WEB_URL
	);
	return betterAuth({
		// GitHub links to an account with Steam; it never signs in
		// (lib/social-links.ts). Its email is not the account's and may be
		// unverified: only the OAuth round trip is trusted. Discord links
		// through the Renown bot's /link only.
		account: {
			accountLinking: {
				allowDifferentEmails: true,
				enabled: true,
				trustedProviders: ["github"],
				updateUserInfoOnLink: false,
			},
		},
		advanced: {
			defaultCookieAttributes: {
				httpOnly: true,
				sameSite: env.BETTER_AUTH_URL.startsWith("https://") ? "none" : "lax",
				secure: env.BETTER_AUTH_URL.startsWith("https://"),
			},
			// The visitor's address for the sign-in limits, from the header the
			// edge proxy sets (apps/server lib/client-ip.ts). X-Forwarded-For is
			// the proxy's own address on prod, which put every visitor in one
			// bucket: a busy minute refused the MOTD sign-in and session reads.
			ipAddress: { ipAddressHeaders: ["x-renown-client-ip"] },
		},
		appName: "renown.tf",
		baseURL: env.BETTER_AUTH_URL,
		database: mongodbAdapter(client),
		emailAndPassword: {
			enabled: true,
			...mails?.emailAndPassword,
		},
		emailVerification: mails?.emailVerification,
		onAPIError: { errorURL: linkFailedURL(env) },
		plugins: [
			polar({
				client: polarClient,
				createCustomerOnSignUp: true,
				// No checkout route until money buys something (MONEY_CHECKOUT_OPEN).
				use: MONEY_CHECKOUT_OPEN
					? [
							checkout({
								authenticatedUsersOnly: true,
								products: [
									{
										productId:
											env.POLAR_RENOWN_PASS_PRODUCT_ID ??
											"configure-renown-pass-in-polar",
										slug: "renown-pass",
									},
									{
										productId:
											env.POLAR_SEASON_PASS_PRODUCT_ID ??
											"configure-season-pass-in-polar",
										slug: "season-pass-0",
									},
									{
										productId:
											env.POLAR_AFTERBURNER_PRODUCT_ID ??
											"configure-afterburner-in-polar",
										slug: "trail-afterburner",
									},
									{
										productId:
											env.POLAR_COPPERLINE_PRODUCT_ID ??
											"configure-copperline-in-polar",
										slug: "banner-copperline",
									},
									{
										productId:
											env.POLAR_RENOWN_PASS_PRODUCT_ID ??
											"configure-renown-pass-in-polar",
										slug: "pro",
									},
								],
								successUrl: env.POLAR_SUCCESS_URL,
							}),
							portal(),
						]
					: [portal()],
			}),
			admin(),
			accountFields(),
			steamOpenId(),
			socialLinksOnly(),
			...secondStepPlugins(env.RENOWN_WEB_URL),
		],
		secret: env.BETTER_AUTH_SECRET,
		// How fresh a sign-in must be is the second step's own rule
		// (lib/second-step-gates.ts), which can also ask for a confirmation.
		session: { freshAge: 0 },
		socialProviders: linkProviders(env),
		trustedOrigins: [env.RENOWN_WEB_URL],
		user: { additionalFields: USER_FIELDS },
	});
}

export const auth = createAuth();
