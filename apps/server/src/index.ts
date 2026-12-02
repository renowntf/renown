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
import { registerAchievementRoutes } from "./routes/achievements";
import { registerClassMasteryRoutes } from "./routes/class-mastery";
import { registerAdminRoutes } from "./routes/admin";
import { registerEnlistmentRoutes } from "./routes/enlistment";
import { registerGameServerRoutes } from "./routes/game-server";
import {
	registerGameServerLoadoutRoutes,
	SERVER_LOADOUT_PATH,
} from "./routes/game-server-loadout";
import { registerLiveRoutes } from "./routes/live";
import { registerPartyRoutes } from "./routes/party";
import { registerPlayerRoutes } from "./routes/player";
import { registerPortalRoutes } from "./routes/portal";
import { registerQueueRoutes } from "./routes/queue";
import { registerRobotRoutes } from "./routes/robots";
import { registerTimerRoutes } from "./routes/timer";
import { aiRequestSchema } from "./schemas";
import { BootstrapCache } from "./services/bootstrap-cache";
import { ensureReadIndexes } from "./store";
import { ensureTimerIndexes } from "./timer-store";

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
		allowMethods: ["GET", "POST", "OPTIONS"],
		credentials: true,
		origin: env.CORS_ORIGIN,
	})
);

// The largest body each write endpoint accepts, in bytes.
const BODY_LIMITS = [
	["/api/renown/server-sync", 1_000_000, "Sync payload is too large"],
	["/api/renown/server-heartbeat", 16_384, "Heartbeat payload is too large"],
	[SERVER_LOADOUT_PATH, 16_384, "Loadout report is too large"],
	["/api/renown/server-live", 131_072, "Live match payload is too large"],
	["/api/renown/motd-ticket", 4096, "MOTD ticket request is too large"],
	["/api/renown/timer/runs", 32_768, "Timed run is too large"],
	["/api/renown/server-robots", 65_536, "Robot report is too large"],
	["/api/renown/admin/config", 250_000, "Admin configuration is too large"],
	["/api/renown/profile", 16_384, "Profile payload is too large"],
	[
		"/api/renown/spell-shop/purchase",
		4096,
		"Spell purchase payload is too large",
	],
	["/api/renown/enlistment", 4096, "Enlistment is too large"],
	["/api/renown/queue", 4096, "Queue request is too large"],
	["/api/renown/queue/leave", 4096, "Queue request is too large"],
	["/api/renown/party/*", 4096, "Party request is too large"],
	["/ai", 200_000, "AI request is too large"],
] as const;
for (const [path, maxSize, error] of BODY_LIMITS) {
	app.use(path, bodyLimit({ maxSize, onError: (c) => c.json({ error }, 413) }));
}

app.on(["POST", "GET"], "/api/auth/*", (c) => auth.handler(c.req.raw));

registerPortalRoutes(app);
registerPlayerRoutes(app);
registerQueueRoutes(app);
registerPartyRoutes(app);
registerEnlistmentRoutes(app);
registerAdminRoutes(app);
registerGameServerRoutes(app);
registerGameServerLoadoutRoutes(app);
registerLiveRoutes(app);
registerTimerRoutes(app);
registerRobotRoutes(app);
registerAchievementRoutes(app);
registerClassMasteryRoutes(app);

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
	runtime.runFork(ensureRobotLogIndexes);
	runtime.runFork(ensureAchievementIndexes);
	runtime.runFork(ensureMasteryIndexes);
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
