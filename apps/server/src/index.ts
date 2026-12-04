import { fileURLToPath } from "node:url";
import { devToolsMiddleware } from "@ai-sdk/devtools";
import { google } from "@ai-sdk/google";
import { serve } from "@hono/node-server";
import { auth } from "@renown/auth";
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

import { ensureAchievementIndexes } from "./achievement-store";
import { BODY_LIMITS } from "./body-limits";
import { ensureClassClearIndexes } from "./class-clear-store";
import { ensureCollectorIndexes } from "./collector-store";
import { ensureCommunityGoalIndexes } from "./community-goals-store";
import { ensureContractPayoutIndexes } from "./contract-payout-store";
import { ensureContractRotationIndexes } from "./contract-rotation-store";
import { ensureRotationClearIndexes } from "./rotation-clear-store";
import { ensureCountryIndexes } from "./country-store";
import { ensureRecruitIndexes } from "./recruit-drive";
import { ensureShowcaseIndexes } from "./showcase-store";
import { ensureMasteryIndexes } from "./mastery-store";
import {
	type AppEnv,
	decode,
	jsonBody,
	requireSession,
	route,
	runtime,
} from "./http";
import { ensureRobotLogIndexes } from "./robot-log-store";
import { ensureRunPickIndexes } from "./run-picks-store";
import { registerAchievementRoutes } from "./routes/achievements";
import { registerClassClearRoutes } from "./routes/class-clears";
import { registerClassMasteryRoutes } from "./routes/class-mastery";
import { registerCollectorRoutes } from "./routes/collector";
import { registerCommunityGoalRoutes } from "./routes/community-goals";
import { registerContractRotationRoutes } from "./routes/contract-rotation";
import { registerCountryBoardRoutes } from "./routes/country-boards";
import { registerCosmeticsRoutes } from "./routes/cosmetics";
import { registerBirthdayRoutes } from "./routes/birthday";
import { registerDailyDutyRoutes } from "./routes/daily-duty";
import { registerServiceRoutes } from "./routes/service";
import { registerSeasonPassRoutes } from "./routes/season-pass";
import { registerShortHandedRoutes } from "./routes/short-handed";
import { registerShowcaseRoutes } from "./routes/showcase";
import { registerSurgeRoutes } from "./routes/surges";
import { ensureSurgeIndexes } from "./surge-store";
import { ensureSeasonPassIndexes } from "./season-pass-store";
import { ensureServiceBadgeIndexes } from "./service-store";
import { ensureBirthdayIndexes } from "./birthday-store";
import { ensureDailyDutyIndexes } from "./daily-duty-store";
import type { ErrorAnswer } from "./errors";
import {
	ensureMatchRatingIndexes,
	registerMatchRatingRoutes,
} from "./routes/match-ratings";
import { registerPublicMatchRatingRoutes } from "./routes/match-ratings-public";
import { ensureMvmStatsIndexes } from "./routes/mvm-stats";
import {
	ensureSiteRatingIndexes,
	registerSiteRatingRoutes,
} from "./routes/site-ratings";
import { registerAdminRoutes } from "./routes/admin";
import { registerFleetCapRoutes } from "./routes/fleet-cap";
import { registerEnlistmentRoutes } from "./routes/enlistment";
import { registerGameServerRoutes } from "./routes/game-server";
import { registerGameServerLoadoutRoutes } from "./routes/game-server-loadout";
import { registerLevelRoutes } from "./routes/levels";
import { registerLiveRoutes } from "./routes/live";
import { registerLoadoutRoutes } from "./routes/loadout";
import { registerMatchmakingSettingsRoutes } from "./routes/matchmaking-settings";
import { registerNotificationRoutes } from "./routes/notifications";
import { ensureAnnouncementIndexes } from "./announcement-store";
import { ensureNotificationIndexes } from "./notification-store";
import { registerPartyRoutes } from "./routes/party";
import { registerPlayerRoutes } from "./routes/player";
import { registerPortalRoutes } from "./routes/portal";
import { registerPublicReadRoutes } from "./routes/public-reads";
import { registerQueueRoutes } from "./routes/queue";
import { registerRobotRoutes } from "./routes/robots";
import { registerRunPickRoutes } from "./routes/run-picks";
import { registerGauntletRoutes } from "./routes/gauntlet";
import { registerServerAccessRoutes } from "./routes/server-access";
import { registerStatusRoutes } from "./routes/status";
import {
	ensureRunStatsIndexes,
	registerRunStatsRoutes,
} from "./routes/run-stats";
import { registerTimerRoutes } from "./routes/timer";
import { registerTunableRoutes } from "./routes/tunables";
import { registerWeaponRoutes } from "./routes/weapons";
import { ensureXpromoIndexes, registerXpromoRoutes } from "./routes/xpromo";
import { aiRequestSchema } from "./schemas";
import { BootstrapCache } from "./services/bootstrap-cache";
import { ensureReadIndexes } from "./store";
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

for (const { error, maxSize, path } of BODY_LIMITS) {
	app.use(
		path,
		bodyLimit({
			maxSize,
			onError: (c) => c.json({ error } satisfies ErrorAnswer, 413),
		})
	);
}

app.on(["POST", "GET"], "/api/auth/*", (c) => auth.handler(c.req.raw));

registerPortalRoutes(app);
registerPlayerRoutes(app);
registerQueueRoutes(app);
registerPartyRoutes(app);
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
registerSurgeRoutes(app);
registerShortHandedRoutes(app);
registerPublicReadRoutes(app);
registerStatusRoutes(app);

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
	const server = serve({
		fetch: app.fetch,
		port: Number.parseInt(process.env.PORT ?? "3000", 10),
	});
	// On a stop signal, take no new requests, let the running ones finish,
	// close the services (the database connection with them), then exit. A
	// deploy no longer waits for a kill, and no write is cut off half way.
	const shutdown = () => {
		const stop = () => runtime.dispose().finally(() => process.exit(0));
		server.close(stop);
		// A request that hangs must not hold the deploy: stop anyway.
		setTimeout(stop, SHUTDOWN_GRACE_MS).unref();
	};
	process.once("SIGINT", shutdown);
	process.once("SIGTERM", shutdown);
}

export { invalidatePortalBootstrap };
export default app;
