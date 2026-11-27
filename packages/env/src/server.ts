import "dotenv/config";
import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

export const env = createEnv({
	emptyStringAsUndefined: true,
	runtimeEnv: process.env,
	server: {
		BETTER_AUTH_SECRET: z.string().min(32),
		BETTER_AUTH_URL: z.url(),
		CORS_ORIGIN: z.url(),
		DATABASE_URL: z.string().min(1),
		NODE_ENV: z
			.enum(["development", "production", "test"])
			.default("development"),
		POLAR_ACCESS_TOKEN: z.string().min(1),
		POLAR_AFTERBURNER_PRODUCT_ID: z.string().min(1).optional(),
		POLAR_AUSTRALIUM_CRATE_PRODUCT_ID: z.string().min(1).optional(),
		POLAR_AUSTRALIUM_STARTER_PRODUCT_ID: z.string().min(1).optional(),
		POLAR_AUSTRALIUM_VAULT_PRODUCT_ID: z.string().min(1).optional(),
		POLAR_COPPERLINE_PRODUCT_ID: z.string().min(1).optional(),
		POLAR_RENOWN_PASS_PRODUCT_ID: z.string().min(1).optional(),
		POLAR_SEASON_PASS_PRODUCT_ID: z.string().min(1).optional(),
		POLAR_SERVER: z.enum(["production", "sandbox"]).default("sandbox"),
		POLAR_SUCCESS_URL: z.url(),
		RENOWN_SYNC_SERVER_ID: z
			.string()
			.regex(/^[a-z0-9_-]{1,32}$/)
			.optional(),
		RENOWN_SYNC_SERVER_IDS: z
			.string()
			.regex(/^[a-z0-9_-]{1,32}(,[a-z0-9_-]{1,32})*$/)
			.optional(),
		RENOWN_SYNC_TOKEN: z.string().min(32).optional(),
		// Buying spell imprints on the website. Keep it off until game servers
		// add the Spell Shards a player earns to the web balance: today the
		// plugin replaces a player's in-game shards and imprints with the web
		// record, so a purchase would freeze their balance.
		RENOWN_WEB_SPELL_PURCHASES: z.enum(["on", "off"]).default("off"),
		RENOWN_WEB_URL: z.url(),
		// Steam OpenID verifies its callback without this key. When configured,
		// the server uses it only to enrich a new account with Steam's profile
		// display name and avatar; it is never exposed to the browser.
		STEAM_API_KEY: z
			.string()
			.regex(/^[A-Fa-f0-9]{32}$/)
			.optional(),
	},
	skipValidation: !!process.env.SKIP_ENV_VALIDATION,
});
