import {
	getPlaylistStates,
	isPlaylistId,
	type PlaylistId,
	rotationAnswer,
	rotationEditPlan,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { requireArea } from "../admin-access";
import {
	type AppEnv,
	decode,
	jsonBody,
	refuse,
	requireJson,
	route,
} from "../http";
import {
	readRecordedWindows,
	recordPlaylistWindows,
	savePlaylistOverride,
} from "../playlist-rotation-store";
import { BootstrapCache } from "../services/bootstrap-cache";
import { readRenownConfig } from "../store";

// The admin rotation page (game-data rotation-admin.ts): every playlist's
// recent windows, the running one and the ones coming, and staff edits to
// the running and coming ones. An edit reaches the site and the game
// servers through readRenownConfig. Admins only (the "season" area).

const rotationEditSchema = z
	.object({
		entryIds: z.array(z.string().min(1).max(200)).max(50).nullable(),
		key: z.string().min(1).max(40),
		playlistId: z.string().refine(isPlaylistId),
	})
	.strict();

const rotationAnswerNow = Effect.gen(function* () {
	const config = yield* readRenownConfig;
	const now = new Date(yield* Clock.currentTimeMillis);
	// The running windows are recorded here too, so the page's history
	// starts even before anyone opens the Play screen.
	yield* recordPlaylistWindows(getPlaylistStates(now, config), config, now);
	return rotationAnswer(now, config, yield* readRecordedWindows(now));
});

export function registerRotationRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/admin/rotations",
		route(
			Effect.fn("GET /api/renown/admin/rotations")(function* (c) {
				yield* requireArea(c, "season");
				return c.json(yield* rotationAnswerNow);
			})
		)
	);

	// One window's missions in order, or `entryIds: null` for its own picks.
	app.post(
		"/api/renown/admin/rotations",
		route(
			Effect.fn("POST /api/renown/admin/rotations")(function* (c) {
				const staff = yield* requireArea(c, "season");
				yield* requireJson(c, "Rotation edit must be JSON");
				const edit = yield* decode(
					rotationEditSchema,
					yield* jsonBody(c),
					400,
					"Invalid rotation edit"
				);
				const config = yield* readRenownConfig;
				const now = new Date(yield* Clock.currentTimeMillis);
				// Checked by the schema.
				const playlistId = edit.playlistId as PlaylistId;
				const plan = rotationEditPlan(
					{ entryIds: edit.entryIds, key: edit.key, playlistId },
					now,
					config
				);
				if ("problem" in plan) {
					return yield* refuse(400, plan.problem);
				}
				yield* savePlaylistOverride({
					at: now,
					by: staff.name || "Admin",
					endsAt: plan.endsAt,
					entries: plan.entries,
					key: edit.key,
					playlistId,
				});
				const cache = yield* BootstrapCache;
				yield* cache.invalidate;
				return c.json(yield* rotationAnswerNow);
			})
		)
	);
}
