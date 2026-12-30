import type { Hono } from "hono";

import type { AppEnv } from "../http";
import { registerCompletionistsRoutes } from "./completionists";
import { registerHonorsRoutes } from "./honors";
import { registerMvmStatsRoutes } from "./mvm-stats";

// Public reads the site calls that no other register call in index.ts
// mounts. Each one keeps its handlers, store and cache in its own module;
// this only puts them on the app.
//   MvM stats (routes/mvm-stats.ts): GET /api/renown/stats/player/:steamId,
//   /api/renown/stats/board and /api/renown/stats/community.
//   Completionists (routes/completionists.ts):
//   GET /api/renown/stats/completionists.
//   Honours (routes/honors.ts): GET /api/renown/honors.
export function registerPublicReadRoutes(app: Hono<AppEnv>): void {
	registerMvmStatsRoutes(app);
	registerCompletionistsRoutes(app);
	registerHonorsRoutes(app);
}
