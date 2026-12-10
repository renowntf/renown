import { fileURLToPath } from "node:url";
import { devToolsMiddleware } from "@ai-sdk/devtools";
import { google } from "@ai-sdk/google";
import { serve } from "@hono/node-server";
import { auth } from "@renown/auth";
import { setAccountDataHandler } from "@renown/auth/lib/account-join";
import { client } from "@renown/db";
import { env } from "@renown/env/server";
import {
	convertToModelMessages,
	createUIMessageStreamResponse,
	streamText,
	toUIMessageStream,
	wrapLanguageModel,
} from "ai";
import { Effect } from "effect";
import { initLogger } from "evlog";
import { createAILogger, createEvlogIntegration } from "evlog/ai";
import {
	type BetterAuthInstance,
	createAuthMiddleware,
} from "evlog/better-auth";
import { createFsDrain } from "evlog/fs";
import { evlog } from "evlog/hono";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";

import { accountDataHandler } from "./account-data";
import { ensureAchievementIndexes } from "./achievement-store";
import { ensureAnnouncementIndexes } from "./announcement-store";
import { ensureBirthdayIndexes } from "./birthday-store";
import { ensureChatModerationIndexes } from "./chat/chat-moderation-store";
import { ensureChatIndexes } from "./chat/chat-store";
import { ensureClassClearIndexes } from "./class-clear-store";
import { ensureCollectorIndexes } from "./collector-store";
import { ensureCommunityGoalIndexes } from "./community-goals-store";
import { ensureContractPayoutIndexes } from "./contract-payout-store";
import { ensureContractRotationIndexes } from "./contract-rotation-store";
import { ensureCountryIndexes } from "./country-store";
import { ensureDailyDutyIndexes } from "./daily-duty-store";
import { ensureDiscordIndexes } from "./discord/link-store";
import { closeAllStreams } from "./events/streams";
import {
	type AppEnv,
	decode,
	jsonBody,
	requireSession,
	route,
	runtime,
} from "./http";
import { ensureMasteryIndexes } from "./mastery-store";
import { ensureNotificationIndexes } from "./notification-store";
import { ensureRecruitIndexes } from "./recruit-drive";
import { ensureRobotLogIndexes } from "./robot-log-store";
import { ensureRotationClearIndexes } from "./rotation-clear-store";
import { registerAchievementRoutes } from "./routes/achievements";
import { registerAdminRoutes } from "./routes/admin";
import { registerBirthdayRoutes } from "./routes/birthday";
import { registerChatRoutes } from "./routes/chat";
import { registerChatGameRoutes } from "./routes/chat-game";
import { registerChatModerationRoutes } from "./routes/chat-moderation";
import { registerClassClearRoutes } from "./routes/class-clears";
import { registerClassMasteryRoutes } from "./routes/class-mastery";
import { registerCollectorRoutes } from "./routes/collector";
import { registerCommunityGoalRoutes } from "./routes/community-goals";
import { registerContractRotationRoutes } from "./routes/contract-rotation";
import { registerCosmeticsRoutes } from "./routes/cosmetics";
import { registerCountryBoardRoutes } from "./routes/country-boards";
import { registerDailyDutyRoutes } from "./routes/daily-duty";
import {
	DISCORD_INTERACTION_MAX_BYTES,
	DISCORD_INTERACTIONS_PATH,
	registerDiscordInteractionRoutes,
} from "./routes/discord-interactions";
import { DISCORD_LINK_PATH, registerDiscordLinkRoutes } from "./routes/discord-link";
import { registerEnlistmentRoutes } from "./routes/enlistment";
import { registerEventRoutes } from "./routes/events";
import { registerFleetCapRoutes } from "./routes/fleet-cap";
import { registerGameServerRoutes } from "./routes/game-server";
import {
	registerGameServerLoadoutRoutes,
	SERVER_LOADOUT_PATH,
} from "./routes/game-server-loadout";
import { registerGauntletRoutes } from "./routes/gauntlet";
import { registerHeadRoutes } from "./routes/heads";
import { registerLevelRoutes } from "./routes/levels";
import { registerLiveRoutes } from "./routes/live";
import { registerLiveCountRoutes } from "./routes/live-counts";
import { registerLoadoutRoutes } from "./routes/loadout";
import {
	ensureMatchRatingIndexes,
	registerMatchRatingRoutes,
} from "./routes/match-ratings";
import { registerPublicMatchRatingRoutes } from "./routes/match-ratings-public";
import { registerMatchmakingSettingsRoutes } from "./routes/matchmaking-settings";
import { ensureMvmStatsIndexes } from "./routes/mvm-stats";
import { registerNotificationRoutes } from "./routes/notifications";
import { registerPartyRoutes } from "./routes/party";
import { registerPlayerRoutes } from "./routes/player";
import { registerPortalRoutes } from "./routes/portal";
import { registerPostMatchRoutes } from "./routes/post-match";
import { registerPublicReadRoutes } from "./routes/public-reads";
import { registerQueueRoutes } from "./routes/queue";
import { registerRecordsGateRoutes } from "./routes/records-gate";
import { registerRobotRoutes } from "./routes/robots";
import { registerRunPickRoutes } from "./routes/run-picks";
import {
	ensureRunStatsIndexes,
	registerRunStatsRoutes,
} from "./routes/run-stats";
import { registerSeasonPassRoutes } from "./routes/season-pass";
import { registerServerAccessRoutes } from "./routes/server-access";
import { registerServiceRoutes } from "./routes/service";
import { registerShortHandedRoutes } from "./routes/short-handed";
import { registerShowcaseRoutes } from "./routes/showcase";
import {
	ensureSiteRatingIndexes,
	registerSiteRatingRoutes,
} from "./routes/site-ratings";
import { registerSurgeRoutes } from "./routes/surges";
import { registerTimerRoutes } from "./routes/timer";
import { registerTunableRoutes } from "./routes/tunables";
import { registerWeaponRoutes } from "./routes/weapons";
import { ensureXpromoIndexes, registerXpromoRoutes } from "./routes/xpromo";
import { ensureRunPickIndexes } from "./run-picks-store";
import { aiRequestSchema } from "./schemas";
import { ensureSeasonPassIndexes } from "./season-pass-store";
import { ensureServiceBadgeIndexes } from "./service-store";
import { BootstrapCache } from "./services/bootstrap-cache";
import { PostMatch } from "./services/post-match";
import { ensureShowcaseIndexes } from "./showcase-store";
import { ensureReadIndexes } from "./store";
import { ensureSurgeIndexes } from "./surge-store";
import { ensureTimerIndexes } from "./timer-indexes";
import { ensureWeaponMasteryIndexes } from "./weapon-mastery-store";

// The Renown API. Hono routes the requests and runs the middleware. Each
// handler is an Effect: its database, session and game server access are
// services (see ./services), and its failures are typed errors (see ./errors)
// that ./http turns into answers.

initLogger({
	env: { service: "renown-server" },
});

const identifyUser = createAuthMiddleware(auth as BetterAuthInstance, {
	exclude: ["/api/auth/**"],
	maskEmail: true,
});

const app = new Hono<AppEnv>();

app.use(
	evlog({
		drain: process.env.NODE_ENV === "production" ? undefined : createFsDrain(),
	})
);
app.use("*", async (c, next) => {
	await identifyUser(c.get("log"), c.req.raw.headers, c.req.path);
	await next();
});

app.use(
	"/*",
	cors({
		allowHeaders: ["Content-Type", "Authorization"],
		// PATCH and DELETE: the admin's announcements. PUT: the showcase and
		// the site's mission and map ratings.
		allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
		credentials: true,
		origin: env.CORS_ORIGIN,
	})
);

// The largest body each write endpoint accepts, in bytes.
const BODY_LIMITS = [
	["/api/renown/server-sync", 1_000_000, "Sync payload is too large"],
	["/api/renown/server-heartbeat", 16_384, "Heartbeat payload is too large"],
	[SERVER_LOADOUT_PATH, 16_384, "Loadout report is too large"],
	["/api/renown/server-leaver", 1024, "Leaver report is too large"],
	["/api/renown/server-live", 131_072, "Live match payload is too large"],
	["/api/renown/motd-ticket", 4096, "MOTD ticket request is too large"],
	["/api/renown/pick", 1024, "Pick is too large"],
	["/api/renown/server-picks", 16_384, "Pick round is too large"],
	["/api/renown/server-picks/*", 4096, "Pick choices are too large"],
	["/api/renown/timer/runs", 32_768, "Timed run is too large"],
	["/api/renown/server-robots", 65_536, "Robot report is too large"],
	["/api/renown/server-weapons", 262_144, "Weapon report is too large"],
	["/api/renown/admin/config", 250_000, "Admin configuration is too large"],
	["/api/renown/admin/servers/*", 8192, "Server access is too large"],
	["/api/renown/admin/fleet", 1024, "Server cap is too large"],
	["/api/renown/profile", 16_384, "Profile payload is too large"],
	[
		"/api/renown/spell-shop/purchase",
		4096,
		"Spell purchase payload is too large",
	],
	["/api/renown/enlistment", 4096, "Enlistment is too large"],
	["/api/renown/enlistment/drive", 1024, "Drive report is too large"],
	["/api/renown/showcase", 4096, "Showcase is too large"],
	["/api/renown/match-rating", 4096, "Match rating is too large"],
	["/api/renown/ratings/*", 1024, "Rating is too large"],
	[
		"/api/renown/matchmaking-settings",
		1024,
		"Matchmaking settings are too large",
	],
	["/api/renown/queue", 4096, "Queue request is too large"],
	["/api/renown/queue/leave", 4096, "Queue request is too large"],
	["/api/renown/party/*", 4096, "Party request is too large"],
	["/api/renown/post-match/*", 1024, "Post-match request is too large"],
	["/api/renown/xpromo/click", 1024, "Click is too large"],
	["/api/renown/community-goals/*", 1024, "Vote is too large"],
	["/api/renown/season-pass/claim", 1024, "Claim is too large"],
	["/api/renown/notifications/*", 16_384, "Notification request is too large"],
	["/api/renown/admin/announcements", 8192, "Announcement is too large"],
	["/api/renown/admin/announcements/*", 8192, "Announcement is too large"],
	["/api/renown/surges/*", 1024, "Surge request is too large"],
	["/api/renown/chat", 4096, "Chat line is too large"],
	["/api/renown/chat/*", 4096, "Chat request is too large"],
	["/api/renown/server-chat", 4096, "Chat line is too large"],
	["/api/renown/admin/surges/*", 8192, "Surge settings are too large"],
	[
		DISCORD_INTERACTIONS_PATH,
		DISCORD_INTERACTION_MAX_BYTES,
		"Interaction is too large",
	],
	[DISCORD_LINK_PATH, 1024, "Link request is too large"],
	[`${DISCORD_LINK_PATH}/*`, 1024, "Link request is too large"],
	["/ai", 200_000, "AI request is too large"],
] as const;
for (const [path, maxSize, error] of BODY_LIMITS) {
	app.use(path, bodyLimit({ maxSize, onError: (c) => c.json({ error }, 413) }));
}

// Connecting Steam or joining two accounts of one person happens in the
// sign-in routes; this moves the records the API keeps per account.
setAccountDataHandler(accountDataHandler(client));
app.on(["POST", "GET"], "/api/auth/*", (c) => auth.handler(c.req.raw));

registerPortalRoutes(app);
registerRecordsGateRoutes(app);
registerPlayerRoutes(app);
registerQueueRoutes(app);
registerPartyRoutes(app);
registerPostMatchRoutes(app);
registerEnlistmentRoutes(app);
registerAdminRoutes(app);
registerFleetCapRoutes(app);
registerServerAccessRoutes(app);
registerTunableRoutes(app);
registerGameServerRoutes(app);
registerGameServerLoadoutRoutes(app);
registerLiveRoutes(app);
registerTimerRoutes(app);
registerRunStatsRoutes(app);
registerRobotRoutes(app);
registerRunPickRoutes(app);
registerGauntletRoutes(app);
registerWeaponRoutes(app);
registerAchievementRoutes(app);
registerClassMasteryRoutes(app);
registerClassClearRoutes(app);
registerLevelRoutes(app);
registerCollectorRoutes(app);
registerServiceRoutes(app);
registerBirthdayRoutes(app);
registerDailyDutyRoutes(app);
registerShowcaseRoutes(app);
registerMatchRatingRoutes(app);
registerPublicMatchRatingRoutes(app);
registerSiteRatingRoutes(app);
registerXpromoRoutes(app);
registerCommunityGoalRoutes(app);
registerContractRotationRoutes(app);
registerCountryBoardRoutes(app);
registerSeasonPassRoutes(app);
registerLoadoutRoutes(app);
registerMatchmakingSettingsRoutes(app);
registerNotificationRoutes(app);
registerCosmeticsRoutes(app);
registerHeadRoutes(app);
registerSurgeRoutes(app);
registerShortHandedRoutes(app);
registerEventRoutes(app);
registerLiveCountRoutes(app);
registerChatRoutes(app);
registerChatModerationRoutes(app);
registerChatGameRoutes(app);
registerPublicReadRoutes(app);
registerDiscordInteractionRoutes(app);
registerDiscordLinkRoutes(app);

const nativeAppUrl = "renown://";
const allowedNativeProtocols = new Set([
	"exp:",
	new URL(nativeAppUrl).protocol,
]);

app.get("/polar/success", (c) => {
	const requestUrl = new URL(c.req.url);
	const returnUrl = requestUrl.searchParams.get("returnUrl") || nativeAppUrl;

	let redirectUrl: URL;
	try {
		redirectUrl = new URL(returnUrl);
	} catch {
		return c.text("Invalid return URL", 400);
	}

	if (!allowedNativeProtocols.has(redirectUrl.protocol)) {
		return c.text("Invalid return URL", 400);
	}

	return c.redirect(redirectUrl.toString(), 302);
});

app.post(
	"/ai",
	route(
		Effect.fn("POST /ai")(function* (c) {
			yield* requireSession(c);
			const request = yield* decode(
				aiRequestSchema,
				yield* jsonBody(c),
				400,
				"Invalid AI request"
			);
			const messages = yield* Effect.promise(() =>
				convertToModelMessages(request.messages)
			);
			const ai = createAILogger(c.get("log"));
			const model = wrapLanguageModel({
				middleware: devToolsMiddleware(),
				model: google("gemini-2.5-flash"),
			});
			const result = streamText({
				messages,
				model: ai.wrap(model),
				telemetry: {
					integrations: [createEvlogIntegration(ai)],
					isEnabled: true,
				},
			});
			return createUIMessageStreamResponse({
				stream: toUIMessageStream({ stream: result.stream }),
			});
		})
	)
);

app.get("/", (c) => c.text("OK"));

app.get("/health", (c) =>
	c.json({ ok: true, service: "renown-server", time: new Date().toISOString() })
);

/** How long a stop signal waits for running requests. Docker kills at 10 s. */
const SHUTDOWN_GRACE_MS = 8000;

/** Drops the cached public payload after a write that changes it. */
function invalidatePortalBootstrap(): void {
	runtime.runSync(BootstrapCache.use((cache) => cache.invalidate));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
	runtime.runFork(ensureReadIndexes);
	runtime.runFork(ensureTimerIndexes);
	runtime.runFork(ensureRunStatsIndexes);
	runtime.runFork(ensureMvmStatsIndexes);
	runtime.runFork(ensureRobotLogIndexes);
	runtime.runFork(ensureWeaponMasteryIndexes);
	runtime.runFork(ensureAchievementIndexes);
	runtime.runFork(ensureMasteryIndexes);
	runtime.runFork(ensureCollectorIndexes);
	runtime.runFork(ensureContractPayoutIndexes);
	runtime.runFork(ensureContractRotationIndexes);
	runtime.runFork(ensureRotationClearIndexes);
	runtime.runFork(ensureClassClearIndexes);
	runtime.runFork(ensureCountryIndexes);
	runtime.runFork(ensureRecruitIndexes);
	runtime.runFork(ensureShowcaseIndexes);
	runtime.runFork(ensureServiceBadgeIndexes);
	runtime.runFork(ensureBirthdayIndexes);
	runtime.runFork(ensureDailyDutyIndexes);
	runtime.runFork(ensureMatchRatingIndexes);
	runtime.runFork(ensureSiteRatingIndexes);
	runtime.runFork(ensureXpromoIndexes);
	runtime.runFork(ensureCommunityGoalIndexes);
	runtime.runFork(ensureSeasonPassIndexes);
	runtime.runFork(ensureNotificationIndexes);
	runtime.runFork(ensureAnnouncementIndexes);
	runtime.runFork(ensureSurgeIndexes);
	runtime.runFork(ensureRunPickIndexes);
	runtime.runFork(ensureChatIndexes);
	runtime.runFork(ensureChatModerationIndexes);
	runtime.runFork(ensureDiscordIndexes);
	// After a run: countdowns and lobby groups that are due, every second
	// (services/post-match.ts). A failed round is logged; the next one runs.
	runtime.runFork(
		Effect.forever(
			PostMatch.use((postMatch) => postMatch.sweep).pipe(
				Effect.catchCause((cause) =>
					Effect.logWarning("The post-match sweep failed", cause)
				),
				Effect.andThen(Effect.sleep("1 second"))
			)
		)
	);
	const server = serve({
		fetch: app.fetch,
		port: Number.parseInt(process.env.PORT ?? "3000", 10),
	});
	// On a stop signal, take no new requests, let the running ones finish,
	// close the services (the database connection with them), then exit. A
	// deploy no longer waits for a kill, and no write is cut off half way.
	const shutdown = () => {
		const stop = () => runtime.dispose().finally(() => process.exit(0));
		// Open event streams never finish on their own: end them first.
		closeAllStreams();
		server.close(stop);
		// A request that hangs must not hold the deploy: stop anyway.
		setTimeout(stop, SHUTDOWN_GRACE_MS).unref();
	};
	process.once("SIGINT", shutdown);
	process.once("SIGTERM", shutdown);
}

export { invalidatePortalBootstrap };
export default app;
