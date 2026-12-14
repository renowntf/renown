// GitHub and Discord on a Renown account. They are linked to an account that
// already has Steam, to show on the profile and to earn the Contributor badge;
// they are never a way to sign in or to make an account. So:
// - a provider runs only when its client id and secret are both set;
// - `/sign-in/social` is refused for every provider (Steam and email are the
//   only ways in), and so is a link from an account without Steam;
// - the OAuth callback comes back through the site (renown.tf), which hands
//   it to this API (apps/web app/api/auth/callback/[provider]/route.ts), so
//   one callback address is registered with each provider.

import type { BetterAuthPlugin } from "better-auth";
import {
	APIError,
	createAuthMiddleware,
	getSessionFromCtx,
} from "better-auth/api";

export const LINK_PROVIDERS = ["github", "discord"] as const;
export type LinkProvider = (typeof LINK_PROVIDERS)[number];

/** The values each provider needs, from the server env. */
export interface LinkProviderEnv {
	DISCORD_APPLICATION_ID?: string;
	DISCORD_CLIENT_SECRET?: string;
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

/** The providers whose client id and secret are both set, ready to link. */
export function linkProviders(
	env: LinkProviderEnv
): Partial<Record<LinkProvider, ProviderConfig>> {
	const pairs: Record<LinkProvider, [string | undefined, string | undefined]> =
		{
			discord: [env.DISCORD_APPLICATION_ID, env.DISCORD_CLIENT_SECRET],
			github: [env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET],
		};
	const ready: Partial<Record<LinkProvider, ProviderConfig>> = {};
	for (const provider of LINK_PROVIDERS) {
		const [clientId, clientSecret] = pairs[provider];
		if (clientId && clientSecret) {
			ready[provider] = {
				clientId,
				clientSecret,
				disableImplicitSignUp: true,
				disableSignUp: true,
				redirectURI: callbackOf(env, provider),
			};
		}
	}
	return ready;
}

/** Which providers can link now, for the account page. */
export function linkableProviders(
	env: LinkProviderEnv
): Record<LinkProvider, boolean> {
	const ready = linkProviders(env);
	return { discord: !!ready.discord, github: !!ready.github };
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
