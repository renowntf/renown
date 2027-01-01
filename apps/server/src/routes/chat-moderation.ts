import {
	CHAT_MUTE_MAX_MINUTES,
	CHAT_REASON_MAX,
	chatMuteProblem,
	chatName,
	chatOneLine,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { CHAT_PRIVATE, CHAT_UNAVAILABLE } from "../chat/chat-merc";
import {
	closeChatReport,
	deleteChatLine,
	isAnotherMute,
	liftChatMute,
	readChatMod,
	setChatMute,
	shortenedChatMute,
} from "../chat/chat-moderation-store";
import { requireChatStaff } from "../chat/chat-staff";
import { findLastLineOf } from "../chat/chat-store";
import {
	type AppContext,
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireJson,
	route,
} from "../http";
import { Database } from "../services/database";
import { findAccountNameOfSteamId } from "../steam-account";
import { findSteamIdForUser } from "../store";
import { chatLineIdSchema } from "./chat";
import { requireOwnSite } from "./queue";

// Admin routes of the global chat (game-data chat-moderation.ts). Each one
// calls `requireAdmin` first (through chat-staff.ts) and writes who did what
// to the log (chat-moderation-store.ts).

const OWN_SITE = "Chat takes requests from Renown only";

const steamIdSchema = z.string().regex(/^[0-9]{17}$/);
const muteSchema = z
	.object({
		minutes: z.number().int().min(1).max(CHAT_MUTE_MAX_MINUTES).nullable(),
		over: z.string().max(40).optional(),
		reason: z.string().max(CHAT_REASON_MAX * 2),
		steamId: steamIdSchema,
	})
	.strict();
const deleteSchema = z
	.object({
		reason: z
			.string()
			.max(CHAT_REASON_MAX * 2)
			.optional(),
	})
	.strict();

/** The admin of a write, on a request from Renown's own pages. */
const requireStaffWrite = Effect.fnUntraced(function* (c: AppContext) {
	const staff = yield* requireChatStaff(c);
	yield* requireOwnSite(c, OWN_SITE);
	return staff;
});

/** The staff view after a change, so the page shows it at once. */
const modAnswer = Effect.fnUntraced(function* (c: AppContext, now: Date) {
	const database = yield* Database;
	const answer = yield* database
		.run((db) => readChatMod(db, now))
		.pipe(orUnavailable(CHAT_UNAVAILABLE));
	return c.json(answer, 200, CHAT_PRIVATE);
});

export function registerChatModerationRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/chat/mod",
		route(
			Effect.fn("GET /api/renown/chat/mod")(function* (c) {
				yield* requireChatStaff(c);
				return yield* modAnswer(c, new Date(yield* Clock.currentTimeMillis));
			})
		)
	);

	// Removes a line for everyone. The body may carry `{ reason }`.
	app.delete(
		"/api/renown/chat/lines/:id",
		route(
			Effect.fn("DELETE /api/renown/chat/lines/:id")(function* (c) {
				const database = yield* Database;
				const staff = yield* requireStaffWrite(c);
				const id = yield* decode(
					chatLineIdSchema,
					c.req.param("id"),
					404,
					"That line is gone"
				);
				const body = yield* decode(
					deleteSchema,
					(yield* jsonBody(c)) ?? {},
					400,
					"Invalid reason"
				);
				const now = new Date(yield* Clock.currentTimeMillis);
				const removed = yield* database
					.run((db) =>
						deleteChatLine(
							db,
							id,
							chatOneLine(body.reason ?? "", CHAT_REASON_MAX),
							staff,
							now
						)
					)
					.pipe(orUnavailable(CHAT_UNAVAILABLE));
				if (!removed) {
					return yield* refuse(404, "That line is gone", CHAT_PRIVATE);
				}
				return c.json({ removed: true }, 200, CHAT_PRIVATE);
			})
		)
	);

	// Mutes a merc for some minutes, or bans them from chat (minutes null). One
	// that would end sooner than the mute or ban in force is refused with that
	// standing, until the moderator names it as the one to replace (`over`).
	app.post(
		"/api/renown/chat/mod/mutes",
		route(
			Effect.fn("POST /api/renown/chat/mod/mutes")(function* (c) {
				const database = yield* Database;
				const staff = yield* requireStaffWrite(c);
				yield* requireJson(c, "A mute must be JSON");
				const mute = yield* decode(
					muteSchema,
					yield* jsonBody(c),
					400,
					`A mute lasts 1 to ${CHAT_MUTE_MAX_MINUTES} minutes and names a Steam ID`
				);
				const reason = chatOneLine(mute.reason, CHAT_REASON_MAX);
				const problem = chatMuteProblem(mute.minutes, reason);
				if (problem) {
					return yield* refuse(400, problem, CHAT_PRIVATE);
				}
				if ((yield* findSteamIdForUser(staff.id)) === mute.steamId) {
					return yield* refuse(400, "You cannot mute yourself", CHAT_PRIVATE);
				}
				const now = new Date(yield* Clock.currentTimeMillis);
				const standing = yield* database
					.run(async (db) => {
						const longer = await shortenedChatMute(db, mute, now);
						if (longer) {
							return longer;
						}
						// The name as the chat last showed it, or the linked account's
						// for a merc who never wrote; never one sent in.
						const last = await findLastLineOf(db, mute.steamId);
						const name =
							last?.author?.name ??
							chatName(
								(await findAccountNameOfSteamId(db, mute.steamId)) ?? "",
								mute.steamId
							);
						await setChatMute(
							db,
							{ name, steamId: mute.steamId },
							mute.minutes,
							reason,
							staff,
							now
						);
						return null;
					})
					.pipe(orUnavailable(CHAT_UNAVAILABLE));
				if (standing) {
					const error =
						standing.until === null
							? "They are banned from chat already. Nothing was changed."
							: "They are muted for longer already. Nothing was changed.";
					return c.json({ error, standing }, 409, CHAT_PRIVATE);
				}
				return yield* modAnswer(c, now);
			})
		)
	);

	// A lift names the mute the page showed by its `at`: a newer one stays.
	app.delete(
		"/api/renown/chat/mod/mutes/:steamId",
		route(
			Effect.fn("DELETE /api/renown/chat/mod/mutes/:steamId")(function* (c) {
				const database = yield* Database;
				const staff = yield* requireStaffWrite(c);
				const steamId = yield* decode(
					steamIdSchema,
					c.req.param("steamId"),
					404,
					"No such mute"
				);
				const now = new Date(yield* Clock.currentTimeMillis);
				const lifted = yield* database
					.run(async (db) =>
						(await isAnotherMute(db, steamId, c.req.query("at")))
							? "another"
							: liftChatMute(db, steamId, staff, now)
					)
					.pipe(orUnavailable(CHAT_UNAVAILABLE));
				if (lifted === "another") {
					return yield* refuse(
						409,
						"Somebody made another mute or ban after you opened this page. Nothing was lifted. Look at it first.",
						CHAT_PRIVATE
					);
				}
				if (!lifted) {
					return yield* refuse(404, "No such mute", CHAT_PRIVATE);
				}
				return yield* modAnswer(c, now);
			})
		)
	);

	// Closes a report with no action on its line.
	app.post(
		"/api/renown/chat/mod/reports/:id/close",
		route(
			Effect.fn("POST /api/renown/chat/mod/reports/:id/close")(function* (c) {
				const database = yield* Database;
				const staff = yield* requireStaffWrite(c);
				const id = yield* decode(
					chatLineIdSchema,
					c.req.param("id"),
					404,
					"No such report"
				);
				const now = new Date(yield* Clock.currentTimeMillis);
				const closed = yield* database
					.run((db) => closeChatReport(db, id, staff, now))
					.pipe(orUnavailable(CHAT_UNAVAILABLE));
				if (!closed) {
					return yield* refuse(404, "No such report", CHAT_PRIVATE);
				}
				return yield* modAnswer(c, now);
			})
		)
	);
}
