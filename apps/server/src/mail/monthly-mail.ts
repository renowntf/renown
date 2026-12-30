import { renderEmail } from "@renown/emails";
import { emailKey, type SendResult } from "@renown/emails/send";
import { Clock, Effect } from "effect";
import type { Db } from "mongodb";

import { readMercPages } from "../board-picks-store";
import { softly } from "../lib/or-default";
import { Database } from "../services/database";
import { type MailConfig, mailConfig } from "./config";
import {
	claimMonthlyMail,
	createMailIndexes,
	giveBackMonthlyMail,
	type MailReader,
	markMonthlyMailSent,
	readChosenAfter,
	readMailReader,
	wantsMonthlyMail,
} from "./mail-store";
import {
	monthToReport,
	type ReportMonth,
	readMonthlyReport,
} from "./monthly-report";
import { unsubscribeHeaders, unsubscribeUrl } from "./unsubscribe-link";

// The monthly report by email: a merc's month, sent in the first days of the
// next to those who turned it on (mail-store.ts). A round looks through them a
// few at a time and sends each report once. Its place in
// `renown_monthly_mails` is taken before it is sent, and a later try carries
// the same idempotency key, so a merc never gets a month twice. Only a sender
// that refused us surely sent nothing: that place is given back, and the
// report goes out once the key is right. No line this writes names an address;
// the sender logs only its domain.

const BATCH = 25;
const ROUND_EVERY = "1 hour";
const TEMPLATE = "monthly-report";
/** useSend has a mail under this key already, with other numbers in it. */
const ALREADY_THERE = 409;
/** The key or the sender is wrong: no report would get through. */
const SENDER_REFUSED: readonly unknown[] = [401, 403];

/** Tests set these, so no test waits. */
export const monthlyMailTuning = {
	/** Between two batches, so the sender is never flooded. */
	pauseMs: 2000,
};

/**
 * What a try came to. "down" and "refused" mean the sender takes no mail of
 * ours now: one gave no clear answer, so the report may have arrived, the
 * other turned our key away, so it did not.
 */
type Outcome = "down" | "failed" | "refused" | "sent" | "skipped";

function outcomeOf(result: SendResult): Outcome {
	if (result.ok || result.status === ALREADY_THERE) {
		return "sent";
	}
	if (SENDER_REFUSED.includes(result.status)) {
		return "refused";
	}
	return result.reason === "timeout" || result.reason === "unavailable"
		? "down"
		: "failed";
}

async function buildReport(
	db: Db,
	config: MailConfig,
	reader: MailReader,
	month: ReportMonth,
	recordsPageOpen: boolean
) {
	const report = await readMonthlyReport(db, reader.steamId, month);
	const offUrl = unsubscribeUrl(config, reader.userId);
	const { html, subject, text } = renderEmail(
		TEMPLATE,
		{ ...report, recordsPageOpen, steamId: reader.steamId },
		{
			preferencesUrl: new URL("/account#mail", config.siteUrl).toString(),
			recipientName: reader.name,
			siteUrl: config.siteUrl,
			unsubscribeUrl: offUrl,
		}
	);
	return { headers: unsubscribeHeaders(offUrl), html, subject, text };
}

/** Sends one merc their report of the month, unless it went out before. */
async function sendReport(
	db: Db,
	config: MailConfig,
	reader: MailReader,
	month: ReportMonth,
	recordsPageOpen: boolean,
	now: Date
): Promise<Outcome> {
	// Asked again here: a merc may have turned it off since the round began.
	if (
		!(
			(await wantsMonthlyMail(db, reader.userId)) &&
			(await claimMonthlyMail(db, reader.steamId, month.key, now))
		)
	) {
		return "skipped";
	}
	const report = await buildReport(db, config, reader, month, recordsPageOpen);
	const outcome = outcomeOf(
		await config.provider.send({
			...report,
			idempotencyKey: emailKey("monthly", reader.steamId, month.key),
			template: TEMPLATE,
			to: reader.email,
		})
	);
	if (outcome === "sent") {
		await markMonthlyMailSent(db, reader.steamId, month.key, now);
	}
	if (outcome === "refused") {
		await giveBackMonthlyMail(db, reader.steamId, month.key, now);
	}
	return outcome;
}

async function readReaders(
	db: Db,
	userIds: readonly string[],
	now: number
): Promise<MailReader[]> {
	const readers = await Promise.all(
		userIds.map((userId) => readMailReader(db, userId, now))
	);
	return readers.filter((reader) => reader !== null);
}

/** One look through everyone who chose the report. */
export const monthlyMailRound = Effect.fn("monthlyMailRound")(function* () {
	const config = mailConfig();
	const month = monthToReport(new Date(yield* Clock.currentTimeMillis));
	if (!(config && month)) {
		return;
	}
	const database = yield* Database;
	let after = "";
	let chosen: string[];
	do {
		const from = after;
		// Turned on after the month ended: their first report is the next one.
		chosen = yield* database.run((db) =>
			readChosenAfter(db, from, BATCH, month.to)
		);
		const page = chosen;
		const readAt = yield* Clock.currentTimeMillis;
		const readers = yield* database.run((db) => readReaders(db, page, readAt));
		const open = new Set(
			yield* readMercPages(readers.map((reader) => reader.steamId))
		);
		for (const reader of readers) {
			const now = new Date(yield* Clock.currentTimeMillis);
			const outcome = yield* database
				.run((db) =>
					sendReport(db, config, reader, month, open.has(reader.steamId), now)
				)
				.pipe(
					softly("A monthly report could not be made", (): Outcome => "failed")
				);
			if (outcome === "down" || outcome === "refused") {
				yield* Effect.logWarning(
					"The mail sender takes no mail now: the monthly reports wait for the next round"
				);
				return;
			}
		}
		after = chosen.at(-1) ?? after;
		if (chosen.length === BATCH) {
			yield* Effect.sleep(monthlyMailTuning.pauseMs);
		}
	} while (chosen.length === BATCH);
});

/** The hourly round, forked at start. */
export const monthlyMailRounds = Effect.forever(
	monthlyMailRound().pipe(
		Effect.catchCause((cause) =>
			Effect.logWarning("The monthly report round failed", cause)
		),
		Effect.andThen(Effect.sleep(ROUND_EVERY))
	)
);

/** The index the round reads by, made at start. */
export const ensureMailIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run(createMailIndexes)
		.pipe(
			softly("Renown could not create the mail settings index", () => undefined)
		);
});
