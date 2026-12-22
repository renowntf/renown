import {
	PUSH_CATEGORIES,
	type PushAnswer,
	type PushCategory,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import type { Db } from "mongodb";
import { z } from "zod";

import {
	type AppContext,
	type AppEnv,
	jsonBody,
	orUnavailable,
	refuse,
	requireJson,
	requireSession,
	route,
} from "../http";
import { webPushConfig } from "../push/config";
import {
	type PushOwner,
	readPushSettings,
	removePushSubscription,
	savePushSettings,
	savePushSubscription,
} from "../push/push-store";
import { readEndpoint, readPushTarget } from "../push/web-push";
import { Database } from "../services/database";
import { findSteamIdForUser } from "../store";
import { requireOwnSite } from "./queue";

// Browser notifications of the signed-in merc (push/): this browser on or
// off, and one switch per category. Every route answers 404 while the server
// has them off (push/config.ts), and the account page then shows nothing.

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const UNAVAILABLE = "Browser notifications are not available right now";
const PATH = "/api/renown/notifications/push";

const settingsSchema = z
	.partialRecord(z.enum(PUSH_CATEGORIES), z.boolean())
	.refine((settings) => Object.keys(settings).length > 0);

const requirePush = Effect.fnUntraced(function* () {
	const config = webPushConfig();
	if (!config) {
		return yield* refuse(404, "Browser notifications are off", PRIVATE);
	}
	return config;
});

/** The signed-in account and the session this browser holds. */
const requireOwner = Effect.fnUntraced(function* (c: AppContext) {
	const session = yield* requireSession(c, PRIVATE);
	const steamId = yield* findSteamIdForUser(session.user.id);
	return {
		sessionId: session.session?.id ?? null,
		steamId: steamId ?? null,
		userId: session.user.id,
	} satisfies PushOwner;
});

async function answerOf(
	db: Db,
	publicKey: string,
	userId: string
): Promise<PushAnswer> {
	return { publicKey, settings: await readPushSettings(db, userId) };
}

export function registerPushRoutes(app: Hono<AppEnv>): void {
	app.get(
		PATH,
		route(
			Effect.fn(`GET ${PATH}`)(function* (c) {
				const database = yield* Database;
				const { publicKey } = yield* requirePush();
				const session = yield* requireSession(c, PRIVATE);
				const answer = yield* database
					.run((db) => answerOf(db, publicKey, session.user.id))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(answer, 200, PRIVATE);
			})
		)
	);

	/** A change of the merc's own; `read` answers null for a body it refuses. */
	const change = <Input>(
		name: string,
		read: (body: unknown) => Input | null,
		run: (db: Db, owner: PushOwner, input: Input, now: Date) => Promise<void>
	) =>
		app.post(
			`${PATH}/${name}`,
			route(
				Effect.fn(`POST ${PATH}/${name}`)(function* (c) {
					const database = yield* Database;
					yield* requireOwnSite(
						c,
						"Notifications take requests from Renown only"
					);
					const { publicKey } = yield* requirePush();
					const owner = yield* requireOwner(c);
					yield* requireJson(c, "Notification request must be JSON");
					const input = read(yield* jsonBody(c));
					if (input === null) {
						return yield* refuse(400, "Invalid notification request", PRIVATE);
					}
					const now = new Date(yield* Clock.currentTimeMillis);
					const answer = yield* database
						.run(async (db) => {
							await run(db, owner, input, now);
							return answerOf(db, publicKey, owner.userId);
						})
						.pipe(orUnavailable(UNAVAILABLE));
					return c.json(answer, 200, PRIVATE);
				})
			)
		);

	change("subscribe", readPushTarget, savePushSubscription);
	change("unsubscribe", readEndpoint, (db, owner, endpoint) =>
		removePushSubscription(db, owner.userId, endpoint)
	);
	change(
		"settings",
		(body): Partial<Record<PushCategory, boolean>> | null =>
			settingsSchema.safeParse(body).data ?? null,
		(db, owner, settings, now) =>
			savePushSettings(db, owner.userId, settings, now)
	);
}
