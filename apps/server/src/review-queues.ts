import { Effect } from "effect";
import type { Hono } from "hono";

import { ensureApplicationIndexes } from "./applications/application-store";
import type { AppEnv } from "./http";
import { registerApplicationRoutes } from "./routes/applications";
import { registerApplicationAdminRoutes } from "./routes/applications-admin";

// Everything players send for staff to accept or decline (review-answer.ts):
// its routes and the indexes the API makes at start.

export function registerReviewRoutes(app: Hono<AppEnv>): void {
	registerApplicationRoutes(app);
	registerApplicationAdminRoutes(app);
}

export const ensureReviewIndexes = Effect.gen(function* () {
	yield* ensureApplicationIndexes;
});
