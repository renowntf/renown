import { Effect } from "effect";
import type { Hono } from "hono";

import { type AppEnv, refuse, route } from "../http";
import { publishedDocument } from "../openapi";
import { SPEC_PATH } from "../openapi/document";
import { Database } from "../services/database";

// Whether the API is up, and the OpenAPI document that describes it. None
// of these read the session, and only /health/ready asks the database.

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

const NO_STORE = { "Cache-Control": "no-store" } as const;
/** A database that takes longer than this to answer counts as down. */
const DATABASE_WAIT = "2 seconds";

function health(): HealthAnswer {
	return {
		ok: true,
		service: "renown-server",
		time: new Date().toISOString(),
	};
}

export function registerStatusRoutes(app: Hono<AppEnv>): void {
	app.get("/", (c) => c.text("OK"));

	app.get("/health", (c) => c.json(health()));

	app.get(
		"/health/ready",
		route(
			Effect.fn("GET /health/ready")(function* (c) {
				const database = yield* Database;
				yield* database
					.run((db) =>
						db.collection("user").findOne({}, { projection: { _id: 1 } })
					)
					.pipe(
						Effect.timeout(DATABASE_WAIT),
						Effect.catchCause((cause) =>
							Effect.logError("The database does not answer", cause).pipe(
								Effect.andThen(
									refuse(503, "The database does not answer", NO_STORE)
								)
							)
						)
					);
				return c.json(health(), 200, NO_STORE);
			})
		)
	);

	// Built from the route descriptions once, on the first request.
	app.get(SPEC_PATH, (c) => c.json(publishedDocument(), 200, SPEC_CACHE));
}
