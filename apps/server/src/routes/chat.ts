import {
	CHAT_REASON_MAX,
	CHAT_REPORT_REASONS,
	CHAT_TEXT_MAX,
	type ChatAnswer,
	type ChatReportReason,
	chatHandle,
	chatOneLine,
	ownedPassEmotes,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import {
	CHAT_PRIVATE,
	CHAT_UNAVAILABLE,
	chatBadgeRules,
	chatMercOf,
	chatRefusal,
	chatWriterOf,
} from "../chat/chat-merc";
import {
	publicChatMute,
	readChatMute,
	reportChatLine,
} from "../chat/chat-moderation-store";
import { postChatLine } from "../chat/chat-post";
import { chatReportRate, takeRatePlaces } from "../chat/chat-rate";
import { findChatLine, readChatPage } from "../chat/chat-store";
import { grantedItemIds } from "../cosmetics-earned";
import {
	type AppEnv,
	jsonBody,
	orUnavailable,
	refuse,
	requireJson,
	route,
} from "../http";
import { clientIp } from "../lib/client-ip";
import { Database } from "../services/database";
import { requireOwnSite } from "./queue";

// The global chat (game-data chat.ts). Anyone reads; a signed-in merc with
// a linked Steam ID writes and reports. A new line goes to every open chat
// on the topic `chat` of the event stream (routes/events.ts), so no page
// asks again for it. Staff routes are in chat-moderation.ts, the game
// servers' in chat-game.ts.

const OWN_SITE = "Chat takes requests from Renown only";

export const chatLineIdSchema = z.string().regex(/^[0-9]{17}$/);

const postSchema = z
	.object({
		replyTo: chatLineIdSchema.nullable().optional(),
		// Colour codes and control characters are cut before it is measured.
		text: z.string().max(CHAT_TEXT_MAX * 4),
	})
	.strict();

const reportSchema = z
	.object({
		lineId: chatLineIdSchema,
		note: z
			.string()
			.max(CHAT_REASON_MAX * 2)
			.optional(),
		reason: z.custom<ChatReportReason>((value) =>
			(CHAT_REPORT_REASONS as readonly unknown[]).includes(value)
		),
	})
	.strict();

export function registerChatRoutes(app: Hono<AppEnv>): void {
	// The newest lines, or the page before `before`, and the reader's own
	// standing for the composer.
	app.get(
		"/api/renown/chat",
		route(
			Effect.fn("GET /api/renown/chat")(function* (c) {
				const database = yield* Database;
				const before = c.req.query("before");
				if (
					before !== undefined &&
					!chatLineIdSchema.safeParse(before).success
				) {
					return yield* refuse(400, "Unknown chat page", CHAT_PRIVATE);
				}
				const merc = yield* chatMercOf(c);
				const now = new Date(yield* Clock.currentTimeMillis);
				const answer = yield* database
					.run(async (db): Promise<ChatAnswer> => {
						const page = await readChatPage(db, before ?? null);
						const mute = merc?.steamId
							? await readChatMute(db, merc.steamId, now)
							: null;
						const passEmotes = merc?.steamId
							? ownedPassEmotes(await grantedItemIds(db, merc.steamId))
							: [];
						return {
							...page,
							me: merc
								? {
										canPost: merc.steamId !== undefined,
										handle: chatHandle(merc.name),
										moderator: merc.role !== null,
										mute: mute ? publicChatMute(mute) : null,
										passEmotes,
										steamId: merc.steamId ?? null,
									}
								: null,
						};
					})
					.pipe(orUnavailable(CHAT_UNAVAILABLE));
				return c.json(answer, 200, CHAT_PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/chat",
		route(
			Effect.fn("POST /api/renown/chat")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, OWN_SITE);
				const writer = chatWriterOf(c, yield* chatMercOf(c));
				if ("refused" in writer) {
					return writer.refused;
				}
				yield* requireJson(c, "A chat line must be JSON");
				const post = postSchema.safeParse(yield* jsonBody(c));
				if (!post.success) {
					return chatRefusal(c, 400, {
						error: `Keep it to ${CHAT_TEXT_MAX} characters`,
						reason: "invalid",
					});
				}
				const { merc } = writer;
				const context = yield* chatBadgeRules;
				const now = new Date(yield* Clock.currentTimeMillis);
				const result = yield* database
					.run((db) =>
						postChatLine(
							db,
							{
								address: clientIp(c),
								author: {
									avatar: merc.avatar,
									name: merc.name,
									steamId: merc.steamId,
								},
								role: merc.role,
								source: { kind: "web" },
							},
							post.data,
							context,
							now
						)
					)
					.pipe(orUnavailable(CHAT_UNAVAILABLE));
				if ("line" in result) {
					return c.json({ line: result.line }, 201, CHAT_PRIVATE);
				}
				return chatRefusal(
					c,
					result.status,
					result.refusal,
					result.refusal.reason === "rate"
						? { "Retry-After": String(result.refusal.retryAfterSeconds) }
						: {}
				);
			})
		)
	);

	// A merc tells staff about a line. One report per line and merc.
	app.post(
		"/api/renown/chat/report",
		route(
			Effect.fn("POST /api/renown/chat/report")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, OWN_SITE);
				const writer = chatWriterOf(c, yield* chatMercOf(c));
				if ("refused" in writer) {
					return writer.refused;
				}
				yield* requireJson(c, "A report must be JSON");
				const report = reportSchema.safeParse(yield* jsonBody(c));
				if (!report.success) {
					return yield* refuse(400, "Invalid report", CHAT_PRIVATE);
				}
				const reporter = writer.merc.steamId;
				const now = yield* Clock.currentTimeMillis;
				const place = takeRatePlaces(
					[{ key: reporter, window: chatReportRate }],
					now
				);
				if ("waitSeconds" in place) {
					return yield* refuse(429, "Too many reports. Wait a moment.", {
						...CHAT_PRIVATE,
						"Retry-After": String(place.waitSeconds),
					});
				}
				// A report that is refused or fails gives its place back.
				const problem = yield* database
					.run(async (db) => {
						const line = await findChatLine(db, report.data.lineId);
						if (!line) {
							return { error: "That line is gone", status: 404 };
						}
						if (!line.author) {
							return {
								error: "Only a merc's line can be reported",
								status: 400,
							};
						}
						if (line.author.steamId === reporter) {
							return { error: "That is your own line", status: 400 };
						}
						await reportChatLine(
							db,
							line,
							{
								note: chatOneLine(report.data.note ?? "", CHAT_REASON_MAX),
								reason: report.data.reason,
								reporter,
							},
							new Date(now)
						);
						return null;
					})
					.pipe(
						orUnavailable(CHAT_UNAVAILABLE),
						Effect.tapError(() => Effect.sync(place.giveBack))
					);
				if (problem) {
					place.giveBack();
					return yield* refuse(problem.status, problem.error, CHAT_PRIVATE);
				}
				return c.json({ reported: true }, 202, CHAT_PRIVATE);
			})
		)
	);
}
