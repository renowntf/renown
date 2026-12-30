import { parseApplicationInput } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import {
	type Applicant,
	readOwnApplications,
	sendApplication,
} from "../applications/application-store";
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
import { Database } from "../services/database";
import { steamAvatar } from "../steam-friends";
import { requireSteamId } from "../steam-required";
import { requireOwnSite } from "./queue";

// A merc's own applications, for the apply page (renown.tf/apply):
//
//   GET  /api/renown/applications   each role's needs against what the server
//        knows about them, where they stand, and what they sent before
//   POST /api/renown/applications   { role, text, work? }: sends one. The
//        needs and the waiting time are checked again here.

const PRIVATE = { "Cache-Control": "private, no-store" } as const;
const UNAVAILABLE = "Applications are not available right now";

const REFUSALS = {
	closed: "This role takes no applications right now",
	needs: "You do not have everything this role needs yet",
	pending: "You already have an application that waits for an answer",
	waiting: "You have to wait before you apply for this role again",
} as const;

/** The signed-in merc, with the Steam account applications go by. */
const applicantOf = Effect.fnUntraced(function* (c: AppContext) {
	const session = yield* requireSession(c, PRIVATE);
	const steamId = yield* requireSteamId(session.user.id, "apply", PRIVATE, {
		steam64: true,
	});
	return {
		image: steamAvatar(session.user.image),
		name: session.user.name,
		steamId,
		userId: session.user.id,
	} satisfies Applicant;
});

export function registerApplicationRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/applications",
		route(
			Effect.fn("GET /api/renown/applications")(function* (c) {
				const applicant = yield* applicantOf(c);
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				const answer = yield* database
					.run((db) => readOwnApplications(db, applicant, now))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(answer, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/applications",
		route(
			Effect.fn("POST /api/renown/applications")(function* (c) {
				yield* requireOwnSite(c, "Applications come from Renown only");
				yield* requireJson(c, "Send the application as JSON");
				const applicant = yield* applicantOf(c);
				const input = parseApplicationInput(yield* jsonBody(c));
				if (!input) {
					return yield* refuse(400, "Fill in the whole form first", PRIVATE);
				}
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				const sent = yield* database
					.run((db) => sendApplication(db, applicant, input, now))
					.pipe(orUnavailable(UNAVAILABLE));
				if (!sent.ok) {
					return yield* refuse(409, REFUSALS[sent.reason], PRIVATE);
				}
				return c.json(sent.answer, 201, PRIVATE);
			})
		)
	);
}
