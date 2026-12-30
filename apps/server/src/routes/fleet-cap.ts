import {
	type FleetCapView,
	fleetAtCap,
	fleetCapProblem,
	type FleetUsage,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import { requireAdmin } from "../admin-access";
import type { FleetCapSetting } from "../fleet-cap-setting";
import { readFleetCap, saveFleetCap } from "../fleet-cap-store";
import {
	type AppEnv,
	jsonBody,
	orUnavailable,
	refuse,
	requireJson,
	route,
} from "../http";
import { changedMeanwhile, OLD_PAGE } from "../lib/stale-page";
import { Fleet } from "../services/fleet";
import { adminOf } from "./tunables";

// The hard cap on game servers running at once (game-data fleet-cap.ts).
//
//   GET  /api/renown/admin/fleet   admin: the cap in force, whether Admin set
//        it, who changed it when, and the servers that run or start now.
//   POST /api/renown/admin/fleet   admin: { from, maxActive }, maxActive from
//        0 to FLEET_CAP_MAX and `from` the cap the page showed: 409 when
//        another one is in force by now. 0 stops new servers and needs no
//        `from`: a stop never waits. A cap holds for the next start at once.
//        Lowering it stops no running server: those sleep by themselves when
//        empty.

const NO_STORE = { "Cache-Control": "private, no-store" } as const;
const UNAVAILABLE = "The server cap is not available right now";
const FIELDS: readonly string[] = ["from", "maxActive"];

/** The servers that run or start now; null when the provider did not answer. */
const usageNow = Effect.gen(function* () {
	const fleet = yield* Fleet;
	return yield* fleet
		.usage()
		.pipe(
			Effect.catchTag("FleetError", (error) =>
				Effect.as(
					Effect.logWarning(
						"The fleet did not answer for the admin page",
						error.cause
					),
					null
				)
			)
		);
});

function viewOf(
	setting: FleetCapSetting,
	usage: FleetUsage | null
): FleetCapView {
	return {
		atCap: usage !== null && fleetAtCap(usage.active, setting.maxActive),
		history: setting.history,
		maxActive: setting.maxActive,
		set: setting.set,
		updatedAt: setting.updatedAt,
		updatedBy: setting.updatedBy,
		usage,
	};
}

export function registerFleetCapRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/admin/fleet",
		route(
			Effect.fn("GET /api/renown/admin/fleet")(function* (c) {
				yield* requireAdmin(c);
				const setting = yield* readFleetCap.pipe(orUnavailable(UNAVAILABLE));
				return c.json(viewOf(setting, yield* usageNow), 200, NO_STORE);
			})
		)
	);

	app.post(
		"/api/renown/admin/fleet",
		route(
			Effect.fn("POST /api/renown/admin/fleet")(function* (c) {
				yield* requireAdmin(c, "critical");
				yield* requireJson(c, "Server cap payload must be JSON");
				const body = (yield* jsonBody(c)) as Record<string, unknown> | null;
				if (typeof body !== "object" || body === null || Array.isArray(body)) {
					return yield* refuse(400, "Send { from, maxActive }");
				}
				const extra = Object.keys(body).filter((key) => !FIELDS.includes(key));
				if (extra.length > 0) {
					return yield* refuse(400, `Unknown field ${extra.join(", ")}`);
				}
				const problem = fleetCapProblem(body.maxActive);
				if (problem) {
					return yield* refuse(400, problem);
				}
				const maxActive = body.maxActive as number;
				const from =
					maxActive !== 0 && typeof body.from === "number"
						? body.from
						: undefined;
				if (maxActive !== 0 && from === undefined) {
					return yield* refuse(409, OLD_PAGE);
				}
				const by = yield* adminOf(c.req.raw.headers);
				const now = new Date(yield* Clock.currentTimeMillis);
				const setting = yield* saveFleetCap(maxActive, by, now, from).pipe(
					orUnavailable("Could not save the server cap")
				);
				if (!setting) {
					return yield* refuse(409, changedMeanwhile("the server cap"));
				}
				const fleet = yield* Fleet;
				yield* fleet.capChanged(setting.maxActive);
				yield* Effect.logInfo(
					`Server cap set to ${setting.maxActive} by ${by.name || by.id}`
				);
				return c.json(viewOf(setting, yield* usageNow), 200, NO_STORE);
			})
		)
	);
}
