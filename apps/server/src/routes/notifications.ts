import {
	ANNOUNCEMENT_AUDIENCES,
	ANNOUNCEMENT_BODY_MAX,
	ANNOUNCEMENT_SEVERITIES,
	type AnnouncementAudience,
	type AnnouncementSeverity,
	NOTIFICATION_STORE_MAX,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { requireAdmin } from "../admin-access";
import {
	type AnnouncementRefusal,
	createAnnouncement,
	forgetGameAnnouncements,
	readAllAnnouncements,
	takeDownAnnouncement,
	updateAnnouncement,
} from "../announcement-store";
import type { ApiError } from "../errors";
import {
	type AppContext,
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireJson,
	requireSession,
	route,
} from "../http";
import {
	dismiss,
	markRead,
	notificationOwner,
	readNotificationsAnswer,
} from "../notification-answer";
import { Auth } from "../services/auth";
import { Database } from "../services/database";
import { findSteamIdForUser } from "../store";
import { registerMailRoutes } from "./mail";
import { registerPushRoutes } from "./push";
import { requireOwnSite } from "./queue";

// Notifications: the signed-in merc's bell, and the announcements an admin
// writes for everyone. The stores are notification-store.ts and
// announcement-store.ts; the shapes are in `@renown/game-data`
// (notifications.ts). Game servers get the live announcements with their
// heartbeat answer and each merc's unread count with the sync answer
// (notification-producers.ts).

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const UNAVAILABLE = "Notifications are not available right now";
const ADMIN_UNAVAILABLE = "Announcements are not available right now";

/** Ids a read or dismiss names: the merc's own, or `announcement:<id>`. */
const idsSchema = z
	.array(z.string().min(1).max(128))
	.max(NOTIFICATION_STORE_MAX + 50);
const readSchema = z.union([
	z.object({ all: z.literal(true) }).strict(),
	z.object({ ids: idsSchema }).strict(),
]);
const dismissSchema = z.object({ ids: idsSchema }).strict();

const draftFields = {
	audience: z.custom<AnnouncementAudience>((value) =>
		(ANNOUNCEMENT_AUDIENCES as readonly unknown[]).includes(value)
	),
	body: z.string().max(ANNOUNCEMENT_BODY_MAX * 2),
	endsAt: z.string().max(64).nullable(),
	link: z.string().max(500).nullable(),
	severity: z.custom<AnnouncementSeverity>((value) =>
		(ANNOUNCEMENT_SEVERITIES as readonly unknown[]).includes(value)
	),
	startsAt: z.string().max(64).nullable(),
	title: z.string().max(200),
};
const idSchema = z.string().regex(/^[A-Za-z0-9-]{1,64}$/);
/** `key` names the draft, so a post sent again is not a second one. */
const postSchema = z
	.object({ ...draftFields, key: idSchema.optional() })
	.strict();
/** `updatedAt` is the version of the announcement the change was made from. */
const changeSchema = z
	.object({ ...draftFields, updatedAt: z.string().max(64) })
	.partial()
	.strict();

/** The signed-in merc: their Steam ID when they have one, and the mark owner. */
const requireMerc = Effect.fnUntraced(function* (c: AppContext) {
	const session = yield* requireSession(c, PRIVATE);
	const steamId = yield* findSteamIdForUser(session.user.id);
	return { owner: notificationOwner(steamId, session.user.id), steamId };
});

function sinceOf(value: string | undefined): Date | null {
	if (!value) {
		return null;
	}
	const at = new Date(value);
	return Number.isNaN(at.getTime()) ? null : at;
}

/** The admin's name as shown, never a Steam ID. */
const adminName = Effect.fnUntraced(function* (c: AppContext) {
	const auth = yield* Auth;
	const user = (yield* auth.session(c.req.raw.headers))?.user as
		| { name?: unknown }
		| undefined;
	const name =
		typeof user?.name === "string" ? user.name.trim().slice(0, 64) : "";
	return name && !/^[0-9]{17}$/.test(name) ? name : "Admin";
});

function answerOf(
	c: AppContext,
	result: AnnouncementRefusal | { announcement: unknown },
	status: 200 | 201
): Effect.Effect<Response, ApiError> {
	return "error" in result
		? refuse(result.status, result.error)
		: Effect.sync(() => {
				forgetGameAnnouncements();
				return c.json({ announcement: result.announcement }, status);
			});
}

export function registerNotificationRoutes(app: Hono<AppEnv>): void {
	// The merc's list, unread count and the banner's announcements.
	app.get(
		"/api/renown/notifications",
		route(
			Effect.fn("GET /api/renown/notifications")(function* (c) {
				const database = yield* Database;
				const merc = yield* requireMerc(c);
				const now = new Date(yield* Clock.currentTimeMillis);
				const since = sinceOf(c.req.query("since"));
				const answer = yield* database
					.run((db) => readNotificationsAnswer(db, merc, now, since))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(answer, 200, PRIVATE);
			})
		)
	);

	/** A change to the merc's own list, answered with the new list. */
	const change = <Schema extends z.ZodType>(
		path: string,
		schema: Schema,
		run: (
			db: Parameters<Parameters<Database["Service"]["run"]>[0]>[0],
			merc: { owner: string; steamId: string | undefined },
			body: z.output<Schema>,
			now: Date
		) => Promise<void>
	) =>
		app.post(
			path,
			route(
				Effect.fn(`POST ${path}`)(function* (c) {
					const database = yield* Database;
					yield* requireOwnSite(
						c,
						"Notifications take requests from Renown only"
					);
					const merc = yield* requireMerc(c);
					yield* requireJson(c, "Notification request must be JSON");
					const body = yield* decode(
						schema,
						yield* jsonBody(c),
						400,
						"Invalid notification request"
					);
					const now = new Date(yield* Clock.currentTimeMillis);
					const answer = yield* database
						.run(async (db) => {
							await run(db, merc, body, now);
							return readNotificationsAnswer(db, merc, now);
						})
						.pipe(orUnavailable(UNAVAILABLE));
					return c.json(answer, 200, PRIVATE);
				})
			)
		);

	change("/api/renown/notifications/read", readSchema, (db, merc, body, now) =>
		markRead(db, merc, "all" in body ? { all: true } : { ids: body.ids }, now)
	);
	change(
		"/api/renown/notifications/dismiss",
		dismissSchema,
		(db, merc, body, now) => dismiss(db, merc, body.ids, now)
	);
	registerPushRoutes(app);
	registerMailRoutes(app);

	// Admin: every announcement, newest first.
	app.get(
		"/api/renown/admin/announcements",
		route(
			Effect.fn("GET /api/renown/admin/announcements")(function* (c) {
				const database = yield* Database;
				yield* requireAdmin(c);
				const announcements = yield* database
					.run(readAllAnnouncements)
					.pipe(orUnavailable(ADMIN_UNAVAILABLE));
				return c.json({ announcements }, 200, { "Cache-Control": "no-store" });
			})
		)
	);

	app.post(
		"/api/renown/admin/announcements",
		route(
			Effect.fn("POST /api/renown/admin/announcements")(function* (c) {
				const database = yield* Database;
				yield* requireAdmin(c);
				yield* requireJson(c, "Announcement must be JSON");
				const { key, ...draft } = yield* decode(
					postSchema,
					yield* jsonBody(c),
					400,
					"Invalid announcement"
				);
				const createdBy = yield* adminName(c);
				const now = new Date(yield* Clock.currentTimeMillis);
				const result = yield* database
					.run((db) => createAnnouncement(db, draft, createdBy, now, key))
					.pipe(orUnavailable(ADMIN_UNAVAILABLE));
				return yield* answerOf(c, result, 201);
			})
		)
	);

	app.patch(
		"/api/renown/admin/announcements/:id",
		route(
			Effect.fn("PATCH /api/renown/admin/announcements/:id")(function* (c) {
				const database = yield* Database;
				yield* requireAdmin(c);
				yield* requireJson(c, "Announcement must be JSON");
				const id = yield* decode(
					idSchema,
					c.req.param("id"),
					404,
					"No announcement has this id"
				);
				const { updatedAt, ...changes } = yield* decode(
					changeSchema,
					yield* jsonBody(c),
					400,
					"Invalid announcement"
				);
				const now = new Date(yield* Clock.currentTimeMillis);
				const result = yield* database
					.run((db) => updateAnnouncement(db, id, changes, updatedAt, now))
					.pipe(orUnavailable(ADMIN_UNAVAILABLE));
				return yield* answerOf(c, result, 200);
			})
		)
	);

	// Takes it down: it ends now, and the record stays.
	app.delete(
		"/api/renown/admin/announcements/:id",
		route(
			Effect.fn("DELETE /api/renown/admin/announcements/:id")(function* (c) {
				const database = yield* Database;
				yield* requireAdmin(c);
				const id = yield* decode(
					idSchema,
					c.req.param("id"),
					404,
					"No announcement has this id"
				);
				const now = new Date(yield* Clock.currentTimeMillis);
				const result = yield* database
					.run((db) => takeDownAnnouncement(db, id, now))
					.pipe(orUnavailable(ADMIN_UNAVAILABLE));
				return yield* answerOf(c, result, 200);
			})
		)
	);
}
