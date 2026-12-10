import type { Hono } from "hono";

import type { AppEnv } from "../http";
import { publishedDocument } from "../openapi";
import { SPEC_PATH } from "../openapi/document";

// Whether the API is up, and the OpenAPI document that describes it. None
// of these read the session or the database.

/** The answer of GET /health. */
export interface HealthAnswer {
	ok: true;
	service: "renown-server";
	/** The API's clock when it answered (ISO 8601). */
	time: string;
}

const SPEC_CACHE = {
	"Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
} as const;

export function registerStatusRoutes(app: Hono<AppEnv>): void {
	app.get("/", (c) => c.text("OK"));

	app.get("/health", (c) =>
		c.json({
			ok: true,
			service: "renown-server",
			time: new Date().toISOString(),
		} satisfies HealthAnswer)
	);

	// Built from the route descriptions once, on the first request.
	app.get(SPEC_PATH, (c) => c.json(publishedDocument(), 200, SPEC_CACHE));
}
