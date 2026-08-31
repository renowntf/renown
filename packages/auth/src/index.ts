import { expo } from "@better-auth/expo";
import { checkout, polar, portal } from "@polar-sh/better-auth";
import { client } from "@renown/db";
import { env } from "@renown/env/server";
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { admin } from "better-auth/plugins";

import { polarClient } from "./lib/payments";
import { steamOpenId } from "./lib/steam-openid";

export function createAuth() {
	return betterAuth({
		advanced: {
			defaultCookieAttributes: {
				httpOnly: true,
				sameSite: env.BETTER_AUTH_URL.startsWith("https://") ? "none" : "lax",
				secure: env.BETTER_AUTH_URL.startsWith("https://"),
			},
		},
		appName: "renown.tf",
		baseURL: env.BETTER_AUTH_URL,
		// Mongoose pins a compatible MongoDB driver under its own package path, while Better Auth's
		// adapter resolves the workspace driver. Both values are the same runtime Db implementation.
		// @ts-expect-error The duplicate driver versions expose the same Db at runtime but have private type members.
		database: mongodbAdapter(client),
		emailAndPassword: {
			enabled: true,
		},
		plugins: [
			polar({
				client: polarClient,
				createCustomerOnSignUp: true,
				use: [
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
									env.POLAR_AUSTRALIUM_STARTER_PRODUCT_ID ??
									"configure-australium-starter-in-polar",
								slug: "australium-starter",
							},
							{
								productId:
									env.POLAR_AUSTRALIUM_CRATE_PRODUCT_ID ??
									"configure-australium-crate-in-polar",
								slug: "australium-crate",
							},
							{
								productId:
									env.POLAR_AUSTRALIUM_VAULT_PRODUCT_ID ??
									"configure-australium-vault-in-polar",
								slug: "australium-vault",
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
				],
			}),
			expo(),
			admin(),
			steamOpenId(),
		],
		secret: env.BETTER_AUTH_SECRET,
		trustedOrigins: [
			env.RENOWN_WEB_URL,
			"renown://",
			"exp://**",
			"http://localhost:8081",
		],
	});
}

export const auth = createAuth();
