// GitHub on a Renown account, through the renowntf organisation's OAuth app.
// It is linked to an account that already has Steam, to show on the profile
// and to earn the Contributor badge; it is never a way to sign in or to make
// an account. So:
// - GitHub runs only when its client id and secret are both set;
// - `/sign-in/social` is refused for every provider (Steam and email are the
//   only ways in), and so is a link from an account without Steam;
// - the OAuth callback comes back through the site
//   (renown.tf/api/auth/callback/github), which hands it to this API
//   (apps/web app/api/auth/callback/[provider]/route.ts).
// Discord links only through the Renown bot's /link and its one-time code
// (apps/server discord/), so there is no second Discord flow here.

import type { BetterAuthPlugin } from "better-auth";
import {
	APIError,
	createAuthMiddleware,
	getSessionFromCtx,
} from "better-auth/api";

export const LINK_PROVIDERS = ["github"] as const;
export type LinkProvider = (typeof LINK_PROVIDERS)[number];

/** The values GitHub needs, from the server env. */
export interface LinkProviderEnv {
	GITHUB_CLIENT_ID?: string;
	GITHUB_CLIENT_SECRET?: string;
	RENOWN_WEB_URL: string;
}

export const SIGN_IN_REFUSED =
	"GitHub and Discord link to an account; sign in with Steam or your email";
export const STEAM_FIRST = "Connect Steam to this account before you link";

type ProviderConfig = {
	clientId: string;
	clientSecret: string;
	disableImplicitSignUp: true;
	disableSignUp: true;
	redirectURI: string;
};

function callbackOf(env: LinkProviderEnv, provider: LinkProvider): string {
	return `${env.RENOWN_WEB_URL.replace(/\/+$/, "")}/api/auth/callback/${provider}`;
}

/** GitHub, when its client id and secret are both set, ready to link. */
export function linkProviders(
	env: LinkProviderEnv
): Partial<Record<LinkProvider, ProviderConfig>> {
	const clientId = env.GITHUB_CLIENT_ID;
	const clientSecret = env.GITHUB_CLIENT_SECRET;
	if (!(clientId && clientSecret)) {
		return {};
	}
	return {
		github: {
			clientId,
			clientSecret,
			disableImplicitSignUp: true,
			disableSignUp: true,
			redirectURI: callbackOf(env, "github"),
		},
	};
}

/** Where a link ends that came back too late to know where it started: the
 *  account page, which has words for it. Better Auth adds `error`. */
export function linkFailedURL(
	env: Pick<LinkProviderEnv, "RENOWN_WEB_URL">
): string {
	return `${env.RENOWN_WEB_URL.replace(/\/+$/, "")}/account?linked=github`;
}

/** Which Link buttons can start now, for the account page. Discord never
 *  starts here: the bot's /link links it. */
export function linkableProviders(
	env: LinkProviderEnv
): Record<"discord" | "github", boolean> {
	return { discord: false, github: !!linkProviders(env).github };
}

/** Refuses social sign-in, and a link from an account with no Steam. */
export function socialLinksOnly(): BetterAuthPlugin {
	return {
		hooks: {
			before: [
				{
					handler: createAuthMiddleware(() => {
						throw APIError.fromStatus("FORBIDDEN", {
							message: SIGN_IN_REFUSED,
						});
					}),
					matcher: (ctx: { path?: string }) => ctx.path === "/sign-in/social",
				},
				{
					handler: createAuthMiddleware(async (ctx) => {
						const session = await getSessionFromCtx(ctx);
						if (!session) {
							throw APIError.fromStatus("UNAUTHORIZED", {
								message: "Sign in first",
							});
						}
						const accounts = await ctx.context.internalAdapter.findAccounts(
							session.user.id
						);
						if (!accounts.some((account) => account.providerId === "steam")) {
							throw APIError.fromStatus("FORBIDDEN", { message: STEAM_FIRST });
						}
					}),
					matcher: (ctx: { path?: string }) => ctx.path === "/link-social",
				},
			],
		},
		id: "renown-social-links",
		version: "0.1.0",
	};
}
