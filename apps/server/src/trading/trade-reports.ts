import { randomUUID } from "node:crypto";
import {
	type AdminTradeReports,
	type AdminTradeWords,
	CHAT_REPORT_KEEP_DAYS,
	CHAT_REPORT_RATE_LIMITS,
	type ChatReportReason,
	type StaffAction,
	TRADE_REPORT_NOTE_MAX,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { createRateWindow, takeRatePlaces } from "../chat/chat-rate";
import { behindCursor, type ListCursor, listPageOf } from "../lib/list-cursor";
import { upsertOnce } from "../lib/mongo-once";
import { traderName } from "./names";
import {
	refusal,
	sideOf,
	type StoredChatLine,
	TRADE_REPORTS,
	TRADE_VIEWS,
	type TradeRefusal,
	tradesOf,
} from "./trade-model";
import { plainLine } from "./trade-words";

// A merc reports the other one of a trade for what they wrote. The report
// keeps the words as they were, so staff can read them after the trade is
// gone. Staff only ever read the words of a reported trade, and each reading
// is written down.

const DAY_MS = 86_400_000;
const VIEW_KEEP_DAYS = 180;
/** The reports of one page. */
const REPORTS_SHOWN = 50;

/** Reports per merc, as in live chat. */
export const tradeReportRate = createRateWindow(CHAT_REPORT_RATE_LIMITS);

interface StoredReport {
	/** `<trade id>:<steam id of who reported>` */
	_id: string;
	about: string;
	at: Date;
	by: string;
	/** Who closed it last and when; reports closed before this was kept have
	 * neither. */
	closedAt?: Date;
	closedBy?: { id: string; name: string };
	keepUntil: Date;
	lines: StoredChatLine[];
	message: string;
	note: string;
	reason: ChatReportReason;
	status: "closed" | "open";
	tradeId: string;
	/** The merc whose message it is. */
	wrote: string;
}

const reportsOf = (db: Db) => db.collection<StoredReport>(TRADE_REPORTS);

/** Reports a trade the merc is part of. Null when there is no such trade. */
export async function reportTrade(
	db: Db,
	steamId: string,
	report: { id: string; note: string; reason: ChatReportReason },
	now: Date
): Promise<TradeRefusal | { ok: true } | null> {
	const trade = await tradesOf(db).findOne({ _id: report.id });
	if (!(trade && sideOf(trade, steamId)) || trade.kind === "reversal") {
		return null;
	}
	const about = trade.a === steamId ? trade.b : trade.a;
	const said = (trade.live?.chat ?? []).filter((line) => line.by !== null);
	const message = trade.a === about ? trade.message : "";
	if (!(message || said.some((line) => line.by === about))) {
		return refusal("The other merc wrote nothing here.");
	}
	const places = takeRatePlaces(
		[{ key: steamId, window: tradeReportRate }],
		now.getTime()
	);
	if ("waitSeconds" in places) {
		return refusal("You sent a lot of reports. Wait a moment.", 429);
	}
	const _id = `${trade._id}:${steamId}`;
	const fields = {
		keepUntil: new Date(now.getTime() + CHAT_REPORT_KEEP_DAYS * DAY_MS),
		lines: said,
		message,
		note: plainLine(report.note, TRADE_REPORT_NOTE_MAX),
		reason: report.reason,
		status: "open" as const,
	};
	// One that staff closed opens again as a new one, at the top of the list.
	// One that is still open keeps its place.
	const again = await reportsOf(db).updateOne(
		{ _id, status: "closed" },
		{ $set: { ...fields, at: now } }
	);
	if (again.matchedCount === 0) {
		await upsertOnce(() =>
			reportsOf(db).updateOne(
				{ _id },
				{
					$set: fields,
					$setOnInsert: {
						about,
						at: now,
						by: steamId,
						tradeId: trade._id,
						wrote: trade.a,
					},
				},
				{ upsert: true }
			)
		);
	}
	return { ok: true };
}

/** A page of the open reports, newest first, without the words. */
export async function tradeReports(
	db: Db,
	after: ListCursor | null = null
): Promise<AdminTradeReports> {
	const found = await reportsOf(db)
		.find({
			...behindCursor<StoredReport>("at", "newest first", after),
			status: "open",
		})
		.sort({ at: -1, _id: -1 })
		.limit(REPORTS_SHOWN + 1)
		.toArray();
	const { next, rows } = listPageOf(found, REPORTS_SHOWN, (row) => row.at);
	const reports = await Promise.all(
		rows.map(async (row) => ({
			about: { id: row.about, name: await traderName(db, row.about) },
			at: row.at.toISOString(),
			by: { id: row.by, name: await traderName(db, row.by) },
			id: row._id,
			note: row.note,
			reason: row.reason,
			tradeId: row.tradeId,
		}))
	);
	return { next, reports };
}

/** The words of one report, for a member of staff who is written down. */
export async function readReportWords(
	db: Db,
	id: string,
	by: { id: string; name: string },
	now: Date
): Promise<AdminTradeWords | null> {
	const row = await reportsOf(db).findOne({ _id: id });
	if (!row) {
		return null;
	}
	await db
		.collection<{
			_id: string;
			at: Date;
			by: { id: string; name: string };
			keepUntil: Date;
			reportId: string;
			tradeId: string;
		}>(TRADE_VIEWS)
		.insertOne({
			_id: randomUUID(),
			at: now,
			by: { id: by.id, name: by.name },
			keepUntil: new Date(now.getTime() + VIEW_KEEP_DAYS * DAY_MS),
			reportId: row._id,
			tradeId: row.tradeId,
		});
	const names = new Map([
		[row.about, await traderName(db, row.about)],
		[row.by, await traderName(db, row.by)],
	]);
	const nameOf = (steamId: string | null) =>
		names.get(steamId ?? "") ?? "A merc";
	return {
		lines: row.lines.map((line) => ({
			at: line.at.toISOString(),
			by: nameOf(line.by),
			text: line.text,
		})),
		message: row.message ? { by: nameOf(row.wrote), text: row.message } : null,
	};
}

/** Closes a report. False when there is none. Again is fine, and keeps who
 * closed it first. */
export async function closeReport(
	db: Db,
	id: string,
	by: { id: string; name: string },
	now: Date
): Promise<boolean> {
	const closed = await reportsOf(db).updateOne(
		{ _id: id, status: "open" },
		{
			$set: {
				closedAt: now,
				closedBy: { id: by.id, name: by.name },
				status: "closed",
			},
		}
	);
	return (
		closed.matchedCount === 1 ||
		(await reportsOf(db).findOne({ _id: id })) !== null
	);
}

/** The trade reports staff closed last, for the staff log. */
export async function readReportMarks(
	db: Db,
	limit: number
): Promise<StaffAction[]> {
	const rows = await reportsOf(db)
		.find({ closedAt: { $gt: new Date(0) } })
		.sort({ closedAt: -1 })
		.limit(limit)
		.toArray();
	return await Promise.all(
		rows.map(async (row) => ({
			at: (row.closedAt ?? row.at).toISOString(),
			by: row.closedBy?.name ?? "",
			id: row._id,
			label: "Closed a trade report",
			reason: "",
			target: await traderName(db, row.about),
		}))
	);
}
