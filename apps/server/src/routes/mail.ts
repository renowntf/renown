import { env } from "@renown/env/server";
import type { MailAnswer } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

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
import { softly } from "../lib/or-default";
import { mailConfig, unsubscribeSecret } from "../mail/config";
import { readMailAnswer, saveMonthlyMail } from "../mail/mail-store";
import {
	readUnsubscribeToken,
	UNSUBSCRIBE_PATH,
} from "../mail/unsubscribe-link";
import {
	type UnsubscribeView,
	unsubscribePage,
} from "../mail/unsubscribe-page";
import { Database } from "../services/database";
import { requireOwnSite } from "./queue";

// The monthly report by email (mail/): the switch of the signed-in merc, and
// the link in every report that turns it off. The switch answers 404 while the
// server sends no mail (mail/config.ts), and the account page then shows
// nothing. The link works always, for anyone who holds it.

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const UNAVAILABLE = "The monthly report setting is not available right now";
const PATH = "/api/renown/notifications/mail";

const settingsSchema = z.object({ monthly: z.boolean() }).strict();

const PAGE_HEADERS = {
	"Cache-Control": "private, no-store",
	"Content-Security-Policy":
		"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
	// The address of the page holds the signed token.
	"Referrer-Policy": "no-referrer",
};

const requireMail = Effect.fnUntraced(function* () {
	if (!mailConfig()) {
		return yield* refuse(404, "Renown sends no mail", PRIVATE);
	}
});

/** What must be done before the report can go anywhere, or null. */
function missingFor(answer: MailAnswer): string | null {
	if (!answer.steam) {
		return "Connect Steam first: the report is about your runs";
	}
	return answer.address === "confirmed" ? null : "Confirm your email first";
}

function page(
	c: AppContext,
	view: UnsubscribeView,
	status: 200 | 400 | 503
): Response {
	const accountUrl = new URL("/account", env.RENOWN_WEB_URL).toString();
	return c.html(unsubscribePage(view, accountUrl), status, PAGE_HEADERS);
}

/** The account the link in the request names, or null. */
function linkedAccount(c: AppContext): string | null {
	const secret = unsubscribeSecret();
	const token = c.req.query("token");
	return secret && token ? readUnsubscribeToken(secret, token) : null;
}

export function registerMailRoutes(app: Hono<AppEnv>): void {
	app.get(
		PATH,
		route(
			Effect.fn(`GET ${PATH}`)(function* (c) {
				const database = yield* Database;
				yield* requireMail();
				const session = yield* requireSession(c, PRIVATE);
				const answer = yield* database
					.run((db) => readMailAnswer(db, session.user.id))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(answer, 200, PRIVATE);
			})
		)
	);

	// For the sign-in page: a password can only be reset where mail is sent.
	app.get(`${PATH}/available`, (c) =>
		c.json({ available: mailConfig() !== null }, 200, {
			"Cache-Control": "public, max-age=60",
		})
	);

	app.post(
		`${PATH}/settings`,
		route(
			Effect.fn(`POST ${PATH}/settings`)(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(
					c,
					"Notifications take requests from Renown only"
				);
				yield* requireMail();
				const { user } = yield* requireSession(c, PRIVATE);
				yield* requireJson(c, "Notification request must be JSON");
				const { monthly } = yield* decode(
					settingsSchema,
					yield* jsonBody(c),
					400,
					"Invalid notification request"
				);
				const before = yield* database
					.run((db) => readMailAnswer(db, user.id))
					.pipe(orUnavailable(UNAVAILABLE));
				const missing = monthly ? missingFor(before) : null;
				if (missing) {
					return yield* refuse(409, missing, PRIVATE);
				}
				const now = new Date(yield* Clock.currentTimeMillis);
				yield* database
					.run((db) => saveMonthlyMail(db, user.id, monthly, now))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ ...before, monthly }, 200, PRIVATE);
			})
		)
	);

	app.get(UNSUBSCRIBE_PATH, (c) =>
		linkedAccount(c) ? page(c, "ask", 200) : page(c, "broken", 400)
	);

	// The button of the page above, and the one a mail app shows itself.
	app.post(
		UNSUBSCRIBE_PATH,
		route(
			Effect.fn(`POST ${UNSUBSCRIBE_PATH}`)(function* (c) {
				const database = yield* Database;
				const userId = linkedAccount(c);
				if (!userId) {
					return page(c, "broken", 400);
				}
				const now = new Date(yield* Clock.currentTimeMillis);
				const saved = yield* database
					.run((db) => saveMonthlyMail(db, userId, false, now))
					.pipe(
						Effect.as(true),
						softly("A monthly report could not be turned off", () => false)
					);
				return saved ? page(c, "done", 200) : page(c, "unavailable", 503);
			})
		)
	);
}
