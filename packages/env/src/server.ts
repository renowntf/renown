import "dotenv/config";
import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

export const env = createEnv({
	emptyStringAsUndefined: true,
	runtimeEnv: process.env,
	server: {
		// An Alchemy Game Cloud API key (`agc_...`) for RENOWN_FLEET=alchemy.
		// Scope it to the pool servers with the Power permission only.
		ALCHEMY_API_KEY: z.string().min(16).optional(),
		// Only for an Alchemy that is not the hosted one. Must be https.
		ALCHEMY_API_URL: z.url().optional(),
		// The identity for RENOWN_FLEET=azure. It may only read, start and
		// deallocate the one machine of RENOWN_AZURE_VM.
		AZURE_CLIENT_ID: z.string().min(1).optional(),
		AZURE_CLIENT_SECRET: z.string().min(1).optional(),
		AZURE_TENANT_ID: z.string().min(1).optional(),
		BETTER_AUTH_SECRET: z.string().min(32),
		BETTER_AUTH_URL: z.url(),
		CORS_ORIGIN: z.url(),
		DATABASE_URL: z.string().min(1),
		// The Discord bot (apps/server/src/discord). Off while the application
		// id or public key is unset. The public key checks Discord's request
		// signatures. Both are public values.
		DISCORD_APPLICATION_ID: z
			.string()
			.regex(/^[0-9]{15,21}$/)
			.optional(),
		// Role sync with Renown's Discord server (discord/member-sync.ts): the
		// bot token and that server's id. The API uses the token only for that
		// server's members and roles: Renown Contributor and Renown Staff, and
		// a linked member's boost. Unset: no role sync.
		DISCORD_BOT_TOKEN: z.string().min(50).optional(),
		DISCORD_GUILD_ID: z
			.string()
			.regex(/^[0-9]{15,21}$/)
			.optional(),
		DISCORD_PUBLIC_KEY: z
			.string()
			.regex(/^[0-9a-fA-F]{64}$/)
			.optional(),
		// Mail through A Major's useSend (@renown/emails/send): on only when
		// EMAIL_ENABLED is "true", with a key, a sender and no unusable value.
		// Plain strings here, checked there: a wrong one leaves mail off and
		// never stops the server.
		// The key is a sending key for one domain, so EMAIL_FROM must stay on
		// renown.tf ("Renown <no-reply@renown.tf>"); any other domain gets 403.
		EMAIL_ENABLED: z.string().optional(),
		EMAIL_FROM: z.string().optional(),
		// Where replies go, "support@titan.tf". Optional.
		EMAIL_REPLY_TO: z.string().optional(),
		// Linking GitHub to an account (the renowntf org's OAuth app), for the
		// Contributor badge. Without the secret the Link GitHub button is not
		// shown. The callback is RENOWN_WEB_URL/api/auth/callback/github.
		GITHUB_CLIENT_ID: z.string().min(8).default("Ov23ligyjr6JUDFK4YC0"),
		GITHUB_CLIENT_SECRET: z.string().min(16).optional(),
		// A read-only GitHub token for the contributor check. Optional: public
		// reads work without it, at GitHub's lower rate limit.
		GITHUB_TOKEN: z.string().min(16).optional(),
		// The secret of the renowntf/renown pull_request webhook
		// (routes/github-webhook.ts). Unset: every delivery is refused.
		GITHUB_WEBHOOK_SECRET: z.string().min(32).optional(),
		NODE_ENV: z
			.enum(["development", "production", "test"])
			.default("development"),
		POLAR_ACCESS_TOKEN: z.string().min(1),
		POLAR_AFTERBURNER_PRODUCT_ID: z.string().min(1).optional(),
		POLAR_COPPERLINE_PRODUCT_ID: z.string().min(1).optional(),
		POLAR_RENOWN_PASS_PRODUCT_ID: z.string().min(1).optional(),
		POLAR_SEASON_PASS_PRODUCT_ID: z.string().min(1).optional(),
		POLAR_SERVER: z.enum(["production", "sandbox"]).default("sandbox"),
		POLAR_SUCCESS_URL: z.url(),
		// The machine for RENOWN_FLEET=azure, by its resource id
		// (/subscriptions/.../virtualMachines/...), and the Renown server id of
		// the game server on it. That id is in RENOWN_SYNC_SERVER_IDS too.
		RENOWN_AZURE_SERVER: z
			.string()
			.regex(/^[a-z0-9_-]{1,32}$/)
			.optional(),
		RENOWN_AZURE_VM: z.string().min(1).optional(),
		// Free-for-all Expeditions: `on` keeps every server of the
		// expeditions pool awake around the clock, so a join from the TF2
		// server browser always finds it up (billed every hour). `off` (the
		// default) lets them sleep when empty; the site's Join now wakes one.
		RENOWN_EXPEDITION_ALWAYS_ON: z.enum(["on", "off"]).default("off"),
		// Game servers started on demand for the queue. `off` starts nothing:
		// players queue for the servers that are up. `simulated` pretends to
		// start one, for development, and is ignored in production. `alchemy`
		// wakes sleeping servers on Alchemy Game Cloud and needs
		// ALCHEMY_API_KEY and RENOWN_FLEET_SERVERS. `azure` starts and releases
		// one Azure machine and needs the AZURE_ and RENOWN_AZURE_ settings.
		RENOWN_FLEET: z
			.enum(["off", "simulated", "alchemy", "azure"])
			.default("off"),
		// How many servers the queue starts in a day for all players together.
		// Every start is billed for at least an hour. 0 starts none.
		RENOWN_FLEET_DAILY_WAKES: z.coerce
			.number()
			.int()
			.min(0)
			.max(10_000)
			.default(60),
		// The Alchemy server ids of each playlist, for example
		// `missions=id1,id2;expeditions=id3`. Each server is set up once with
		// TF2, the Renown plugin and its sync token, has auto-hibernate on, and
		// its Renown server id is in RENOWN_SYNC_SERVER_IDS.
		RENOWN_FLEET_SERVERS: z
			.string()
			.regex(
				/^[a-z-]{1,32}=[A-Za-z0-9_-]{1,64}(,[A-Za-z0-9_-]{1,64})*(;[a-z-]{1,32}=[A-Za-z0-9_-]{1,64}(,[A-Za-z0-9_-]{1,64})*)*$/
			)
			.optional(),
		// Whether people may play. `closed` (the default) takes sign-ups only:
		// an account enlists for the opening, the server list hides its
		// addresses and the queue refuses. Admins still play, to test. Set it
		// to `open` on the day the servers open.
		RENOWN_PLAY: z.enum(["closed", "open"]).default("closed"),
		RENOWN_SYNC_SERVER_ID: z
			.string()
			.regex(/^[a-z0-9_-]{1,32}$/)
			.optional(),
		RENOWN_SYNC_SERVER_IDS: z
			.string()
			.regex(/^[a-z0-9_-]{1,32}(,[a-z0-9_-]{1,32})*$/)
			.optional(),
		RENOWN_SYNC_TOKEN: z.string().min(32).optional(),
		// The token before this one, set only while the sync token is being
		// changed: game servers with either token are let in. Unset otherwise.
		RENOWN_SYNC_TOKEN_PREVIOUS: z.string().min(32).optional(),
		// The bots' service token: the Steam bot opens tickets with it, and the
		// Steam bot and the Discord presence container pull the staff answers
		// to send (routes/tickets-bot.ts). Without it those routes answer 503.
		RENOWN_BOT_API_TOKEN: z.string().min(32).optional(),
		// Trading between mercs. Off, every trade route answers 404; "staff"
		// opens them to admins and mods only, to try it. The order to turn it
		// on is in docs/internal/trading.mdx.
		RENOWN_TRADING: z.enum(["on", "staff", "off"]).default("off"),
		// Buying spell imprints on the website with Australium bars. Off, the
		// Store lists them and they are bought in the game. On, the wallet
		// pays and the game server picks the imprint up on its next sync.
		RENOWN_WEB_SPELL_PURCHASES: z.enum(["on", "off"]).default("off"),
		RENOWN_WEB_URL: z.url(),
		// Steam OpenID verifies its callback without this key. When configured,
		// the server uses it only to enrich a new account with Steam's profile
		// display name and avatar; it is never exposed to the browser.
		STEAM_API_KEY: z
			.string()
			.regex(/^[A-Fa-f0-9]{32}$/)
			.optional(),
		// Cloudflare Turnstile secret for the sign-up and sign-in captcha.
		// Unset: no captcha check.
		TURNSTILE_SECRET_KEY: z.string().min(1).optional(),
		USESEND_API_KEY: z.string().optional(),
		// Defaults to https://send.amajor.ai.
		USESEND_URL: z.string().optional(),
		// Browser notifications (apps/server/src/push): on only when
		// WEB_PUSH_ENABLED is "true" and all three VAPID values are usable. The
		// keys are one pair, made once (infra/dokploy/README.md); the subject is
		// a mailto: or https: address the push services can reach. Any text is
		// taken here: a wrong value turns them off and never stops the server.
		VAPID_PRIVATE_KEY: z.string().optional(),
		VAPID_PUBLIC_KEY: z.string().optional(),
		VAPID_SUBJECT: z.string().optional(),
		WEB_PUSH_ENABLED: z.string().optional(),
	},
	skipValidation: !!process.env.SKIP_ENV_VALIDATION,
});
