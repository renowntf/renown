import { fileURLToPath } from "node:url";
import { devToolsMiddleware } from "@ai-sdk/devtools";
import { google } from "@ai-sdk/google";
import { serve } from "@hono/node-server";
import { auth } from "@renown/auth";
import { setAccountDataHandler } from "@renown/auth/lib/account-join";
import { setSecondStepEvents } from "@renown/auth/lib/second-step-events";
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
import { ensureAccountIndexes } from "./account-indexes";
import { ensureAchievementIndexes } from "./achievement-store";
import { ensureAnnouncementIndexes } from "./announcement-store";
import { ensureBarIndexes } from "./bar-store";
import { migrateBarsAtStart, retryBarsMigration } from "./bars-migration-start";
import { holdBars } from "./bars-ready";
import { ensureBirthdayIndexes } from "./birthday-store";
import { BODY_LIMITS } from "./body-limits";
import { ensureChatModerationIndexes } from "./chat/chat-moderation-store";
import { ensureChatIndexes } from "./chat/chat-store";
import { ensurePartyChatIndexes } from "./chat/party-chat";
import { ensureClassClearIndexes } from "./class-clear-store";
import { ensureCollectorIndexes } from "./collector-store";
import { ensureCommunityGoalIndexes } from "./community-goals-store";
import { ensureContractPayoutIndexes } from "./contract-payout-store";
import { ensureContractRotationIndexes } from "./contract-rotation-store";
import { ensureCountryIndexes } from "./country-store";
import { ensureDailyDutyIndexes } from "./daily-duty-store";
import { ensureDiscordIndexes } from "./discord/link-store";
import type { ErrorAnswer } from "./errors";
import { closeAllStreams } from "./events/streams";
import { ensureAccountLinkIndexes } from "./github/account-links-store";
import {
	type AppEnv,
	decode,
	jsonBody,
	requireSession,
	route,
	runtime,
} from "./http";
import { linkRounds } from "./link-sync";
import { ensureMasteryIndexes } from "./mastery-store";
import { ensureNotificationIndexes } from "./notification-store";
import { ownSiteChangesOnly } from "./own-site";
import { announcementPushRounds } from "./push/push-send";
import { ensureRecruitIndexes } from "./recruit-drive";
import { ensureRobotLogIndexes } from "./robot-log-store";
import { ensureRotationClearIndexes } from "./rotation-clear-store";
import { registerAccountLinkRoutes } from "./routes/account-links";
import { registerAchievementRoutes } from "./routes/achievements";
import { registerAdminRoutes } from "./routes/admin";
import { registerAdminPortalRoutes } from "./routes/admin-portal";
import { registerRotationRoutes } from "./routes/admin-rotations";
import { registerAdminTeamRoutes } from "./routes/admin-team";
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
import { registerDiscordInteractionRoutes } from "./routes/discord-interactions";
import { registerDiscordLinkRoutes } from "./routes/discord-link";
import { registerEnlistmentRoutes } from "./routes/enlistment";
import { registerEventRoutes } from "./routes/events";
import { registerFleetCapRoutes } from "./routes/fleet-cap";
import { registerGameServerRoutes } from "./routes/game-server";
import { registerGameServerBarRoutes } from "./routes/game-server-bars";
import { registerGameServerLoadoutRoutes } from "./routes/game-server-loadout";
import { registerGauntletRoutes } from "./routes/gauntlet";
import { registerGithubWebhookRoutes } from "./routes/github-webhook";
import { registerHeadRoutes } from "./routes/heads";
import { registerLevelRoutes } from "./routes/levels";
import { registerLiveRoutes } from "./routes/live";
import { registerLiveCountRoutes } from "./routes/live-counts";
import { registerLiveRadarRoutes } from "./routes/live-radar";
import { registerLiveWatchRoutes } from "./routes/live-watch";
import { registerLoadoutRoutes } from "./routes/loadout";
import {
	ensureMatchRatingIndexes,
	registerMatchRatingRoutes,
} from "./routes/match-ratings";
import { registerPublicMatchRatingRoutes } from "./routes/match-ratings-public";
import { registerMatchmakingSettingsRoutes } from "./routes/matchmaking-settings";
import { registerModeRecordsRoutes } from "./routes/mode-records";
import { ensureMvmStatsIndexes } from "./routes/mvm-stats";
import { registerNotificationRoutes } from "./routes/notifications";
import { registerPartyRoutes } from "./routes/party";
import { registerPartyChatRoutes } from "./routes/party-chat";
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
import { registerServerBuildRoutes } from "./routes/server-builds";
import { registerServiceRoutes } from "./routes/service";
import { registerShortHandedRoutes } from "./routes/short-handed";
import { registerShowcaseRoutes } from "./routes/showcase";
import {
	ensureSiteRatingIndexes,
	registerSiteRatingRoutes,
} from "./routes/site-ratings";
import { registerStaffRoutes } from "./routes/staff";
import { registerStaffGameBanRoutes } from "./routes/staff-game-bans";
import { registerStatusRoutes } from "./routes/status";
import { registerSurgeRoutes } from "./routes/surges";
import { registerTicketRoutes } from "./routes/tickets";
import { registerTicketAdminRoutes } from "./routes/tickets-admin";
import { registerTicketBotRoutes } from "./routes/tickets-bot";
import { registerTimerRoutes } from "./routes/timer";
import { registerTimerWaveRoutes } from "./routes/timer-waves";
import { registerTraceRoutes } from "./routes/trace";
import { registerTraceAdminRoutes } from "./routes/trace-admin";
import { registerTraceGameRoutes } from "./routes/trace-game";
import { registerTunableRoutes } from "./routes/tunables";
import { registerWeaponRoutes } from "./routes/weapons";
import { ensureXpromoIndexes, registerXpromoRoutes } from "./routes/xpromo";
import { ensureRunPickIndexes } from "./run-picks-store";
import { aiRequestSchema } from "./schemas";
import { ensureSeasonPassIndexes } from "./season-pass-store";
import { ensureSecondStepIndexes, secondStepNews } from "./second-step-news";
import { ensureServiceBadgeIndexes } from "./service-store";
import { BootstrapCache } from "./services/bootstrap-cache";
import { Database } from "./services/database";
import { GameServers } from "./services/game-servers";
import { PostMatch } from "./services/post-match";
import { ensureShowcaseIndexes } from "./showcase-store";
import { alertStaleStaffSync, STAFF_ALERT_EVERY } from "./staff-alert";
import { ensureStaffIndexes } from "./staff-store";
import { ensureReadIndexes } from "./store";
import { ensureSurgeIndexes } from "./surge-store";
import { ensureTicketIndexes } from "./tickets/ticket-store";
import { ensureTimerIndexes } from "./timer-indexes";
import {
	API_BUILD,
	requestIdMiddleware,
	traceDrain,
} from "./trace/trace-drain";
import { ensureTraceIndexes, flushTraceQueue } from "./trace/trace-store";
import { ensureWeaponMasteryIndexes } from "./weapon-mastery-store";

// The Renown API. Hono routes the requests and runs the middleware. Each
// handler is an Effect: its database, session and game server access are
// services (see ./services), and its failures are typed errors (see ./errors)
// that ./http turns into answers.

initLogger({
	env: {
		commitHash: API_BUILD.commit,
		service: "renown-server",
		version: API_BUILD.version,
	},
	// Request ids are UUIDs: the card-number pattern masks ones whose first 16 hex digits are all
	// numbers, which breaks trace search. Secrets are still scrubbed here and again in trace-model.
	redact: { builtins: ["email", "ipv4", "phone", "jwt", "bearer", "iban"] },
});

const identifyUser = createAuthMiddleware(auth as BetterAuthInstance, {
	exclude: ["/api/auth/**"],
	maskEmail: true,
});

const app = new Hono<AppEnv>();

// One request id per request, in the answer and in every log line; each
// request's wide event is kept 30 days in the trace store
// (trace/trace-drain.ts), so a player's report leads to it.
app.use(requestIdMiddleware);
app.use(
	evlog({
		drain: process.env.NODE_ENV === "production" ? traceDrain : createFsDrain(),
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
		// The site reads each answer's request id for its error reports.
		exposeHeaders: ["x-request-id"],
		origin: env.CORS_ORIGIN,
	})
);
// No other site's page may change anything for a signed-in player.
app.use("*", ownSiteChangesOnly);

for (const { error, maxSize, path } of BODY_LIMITS) {
	app.use(
		path,
		bodyLimit({
			maxSize,
			onError: (c) => c.json({ error } satisfies ErrorAnswer, 413),
		})
	);
}

// Connecting Steam or joining two accounts of one person happens in the
// sign-in routes; this moves the records the API keeps per account.
setAccountDataHandler(accountDataHandler(client));
// A change to someone's two-step sign-in is logged, and the person is told.
setSecondStepEvents((event) => secondStepNews(client, event, new Date()));
app.on(["POST", "GET"], "/api/auth/*", (c) => auth.handler(c.req.raw));

registerPortalRoutes(app);
registerRecordsGateRoutes(app);
registerPlayerRoutes(app);
registerQueueRoutes(app);
registerPartyRoutes(app);
registerPostMatchRoutes(app);
registerEnlistmentRoutes(app);
registerAdminRoutes(app);
registerRotationRoutes(app);
registerFleetCapRoutes(app);
registerServerAccessRoutes(app);
registerServerBuildRoutes(app);
registerTunableRoutes(app);
registerGameServerRoutes(app);
registerGameServerLoadoutRoutes(app);
registerGameServerBarRoutes(app);
registerLiveRoutes(app);
registerLiveRadarRoutes(app);
registerLiveWatchRoutes(app);
registerTimerRoutes(app);
registerTimerWaveRoutes(app);
registerRunStatsRoutes(app);
registerRobotRoutes(app);
registerRunPickRoutes(app);
registerGauntletRoutes(app);
registerModeRecordsRoutes(app);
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
registerPartyChatRoutes(app);
registerChatModerationRoutes(app);
registerStaffRoutes(app);
registerStaffGameBanRoutes(app);
registerChatGameRoutes(app);
registerPublicReadRoutes(app);
registerDiscordInteractionRoutes(app);
registerDiscordLinkRoutes(app);
registerAccountLinkRoutes(app);
registerGithubWebhookRoutes(app);
registerStatusRoutes(app);
registerTraceRoutes(app);
registerTraceGameRoutes(app);
registerTraceAdminRoutes(app);
registerAdminPortalRoutes(app);
registerAdminTeamRoutes(app);
registerTicketRoutes(app);
registerTicketAdminRoutes(app);
registerTicketBotRoutes(app);

// A fault no route answered: its stack goes into the request's wide event
// (and so the trace store), and the answer names the request id.
app.onError((error, c) => {
	c.get("log")?.error?.(error);
	return c.json(
		{
			error: "Something went wrong on our side",
			requestId: c.req.header("x-request-id"),
		},
		500,
		{ "Cache-Control": "no-store" }
	);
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

/** How long a stop signal waits for running requests. Docker kills at 10 s. */
const SHUTDOWN_GRACE_MS = 8000;

/** Drops the cached public payload after a write that changes it. */
function invalidatePortalBootstrap(): void {
	runtime.runSync(BootstrapCache.use((cache) => cache.invalidate));
}

/**
 * The indexes the API makes at start: unique ones among them are what keep a
 * payout, a claim or a mark to one row. The model tests (src/tear) make them
 * on their own database the same way.
 */
const STARTUP_INDEXES = [
	ensureReadIndexes,
	ensureTimerIndexes,
	ensureRunStatsIndexes,
	ensureMvmStatsIndexes,
	ensureRobotLogIndexes,
	ensureWeaponMasteryIndexes,
	ensureAchievementIndexes,
	ensureMasteryIndexes,
	ensureCollectorIndexes,
	ensureContractPayoutIndexes,
	ensureContractRotationIndexes,
	ensureRotationClearIndexes,
	ensureClassClearIndexes,
	ensureCountryIndexes,
	ensureRecruitIndexes,
	ensureShowcaseIndexes,
	ensureServiceBadgeIndexes,
	ensureBirthdayIndexes,
	ensureDailyDutyIndexes,
	ensureMatchRatingIndexes,
	ensureSiteRatingIndexes,
	ensureXpromoIndexes,
	ensureCommunityGoalIndexes,
	ensureSeasonPassIndexes,
	ensureNotificationIndexes,
	ensureAnnouncementIndexes,
	ensureSurgeIndexes,
	ensureRunPickIndexes,
	ensureChatIndexes,
	ensurePartyChatIndexes,
	ensureChatModerationIndexes,
	ensureStaffIndexes,
	ensureDiscordIndexes,
	ensureAccountLinkIndexes,
	ensureBarIndexes,
	ensureAccountIndexes,
	ensureTraceIndexes,
	ensureTicketIndexes,
	ensureSecondStepIndexes,
] as const;

/** Makes every start-up index and waits for them all. */
async function ensureStartupIndexes(): Promise<void> {
	for (const ensure of STARTUP_INDEXES) {
		await runtime.runPromise(ensure);
	}
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
	// No bar wallet write until the bars migration passes (bars-ready.ts).
	holdBars();
	for (const ensure of STARTUP_INDEXES) {
		runtime.runFork(ensure);
	}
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
	// Old currency fields move to Australium bars before any route serves, so
	// no balance is read in the old shape (bars-migration.ts). A run that does
	// not pass keeps the wallets held and is tried again in the background
	// (bars-migration-start.ts); the API serves meanwhile.
	if (!(await runtime.runPromise(migrateBarsAtStart))) {
		runtime.runFork(retryBarsMigration());
	}
	// Linked GitHub and Discord accounts: the hourly round (link-sync.ts).
	runtime.runFork(linkRounds);
	runtime.runFork(announcementPushRounds);
	// Staff sync: owners and admins hear when a game server stops fetching
	// its admins and bans (staff-alert.ts). A failed look changes nothing.
	runtime.runFork(
		Effect.forever(
			Effect.gen(function* () {
				const gameServers = yield* GameServers;
				const database = yield* Database;
				yield* database.run((db) =>
					alertStaleStaffSync(db, gameServers.ids(), new Date())
				);
			}).pipe(
				Effect.catchCause((cause) =>
					Effect.logWarning("The staff sync check failed", cause)
				),
				Effect.andThen(Effect.sleep(STAFF_ALERT_EVERY))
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
		const stop = () =>
			flushTraceQueue()
				.then(() => runtime.dispose())
				.finally(() => process.exit(0));
		// Open event streams never finish on their own: end them first.
		closeAllStreams();
		server.close(stop);
		// A request that hangs must not hold the deploy: stop anyway.
		setTimeout(stop, SHUTDOWN_GRACE_MS).unref();
	};
	process.once("SIGINT", shutdown);
	process.once("SIGTERM", shutdown);
}

export { ensureStartupIndexes, invalidatePortalBootstrap };
export default app;
