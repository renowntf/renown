import type { SecondStepEvent } from "@renown/auth/lib/second-step-events";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { softly } from "./lib/or-default";
import { notifyDb } from "./notification-store";
import {
	logSecondStep,
	SECOND_STEP_LOG,
	SECOND_STEP_LOG_DAYS,
} from "./second-step-store";
import { Database } from "./services/database";
import { findSteamIdForUserDb } from "./steam-account";

// What follows a change to someone's two-step sign-in: a line in the log, and
// a word to the person, so a change they did not make does not go unseen.
// The auth package reports its own events here (index.ts registers it).

type News = SecondStepEvent["kind"] | "reset";

/** What the person reads. A wrong code is only logged. */
const WORDS: Readonly<Partial<Record<News, string>>> = {
	app_added: "An authenticator app was added to your account.",
	app_removed: "Your authenticator app was removed from your account.",
	code_used: "A recovery code was used on your account.",
	codes_made: "New recovery codes were made. Your old ones no longer work.",
	locked: "Too many wrong codes. Codes are off for 15 minutes.",
	passkey_added: "A passkey was added to your account.",
	passkey_removed: "A passkey was removed from your account.",
	reset: "An admin reset your two-step sign-in. Set it up again.",
};

/** Logs one event and tells the person. */
export async function secondStepNews(
	db: Db,
	event: { kind: News; userId: string },
	now: Date
): Promise<void> {
	await logSecondStep(db, { action: null, at: now, ...event });
	const body = WORDS[event.kind];
	const steamId = body ? await findSteamIdForUserDb(db, event.userId) : null;
	if (body && steamId) {
		await notifyDb(
			db,
			steamId,
			{
				body: `${body} Not you? Tell the Renown staff at once.`,
				kind: "announcement",
				link: "/account/security",
				title: "Two-step sign-in",
			},
			now
		);
	}
}

/** `secondStepNews` for a handler: a failure is logged and skipped. */
export const tellSecondStep = Effect.fnUntraced(function* (
	event: { kind: News; userId: string },
	now: Date
) {
	const database = yield* Database;
	yield* database
		.run((db) => secondStepNews(db, event, now))
		.pipe(softly("A two-step sign-in change was not noted", () => undefined));
});

/** The log keeps a year. */
export const ensureSecondStepIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run((db) =>
			db
				.collection(SECOND_STEP_LOG)
				.createIndex(
					{ at: 1 },
					{ expireAfterSeconds: SECOND_STEP_LOG_DAYS * 86_400 }
				)
		)
		.pipe(
			softly("Renown could not create the second step index", () => undefined)
		);
});
