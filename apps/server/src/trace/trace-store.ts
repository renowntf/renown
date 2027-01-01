import { client } from "@renown/db";
import { Effect } from "effect";
import { type Db, type Document, type Filter, ObjectId } from "mongodb";

import { Database } from "../services/database";
import { storedUserIds } from "../steam-account";
import type {
	TraceEvent,
	TraceKind,
	TraceLevel,
	TraceQuery,
} from "./trace-model";

// The trace store: every API request, site error, report and game server
// event of the last 30 days, in one MongoDB collection, so staff can follow a
// player's report to the log lines and the stack behind it
// (routes/trace-admin.ts). MongoDB deletes each event 30 days after it
// happened (the TTL index on `at`).

export const TRACE_EVENTS = "renown_trace_events";
/** How long an event is kept: 30 days and a margin, in seconds. */
export const TRACE_TTL_SECONDS = 32 * 24 * 60 * 60;

export const ensureTraceIndexes = Effect.gen(function* () {
	const database = yield* Database;
	const indexes: [Document, Document?][] = [
		[{ at: 1 }, { expireAfterSeconds: TRACE_TTL_SECONDS }],
		[{ at: -1, steamId: 1 }],
		[{ at: -1, userId: 1 }],
		[{ at: -1, serverId: 1 }],
		[{ at: -1, kind: 1, level: 1 }],
		[{ requestId: 1 }],
		[{ requestIds: 1 }],
		[{ errorId: 1 }],
		[{ reportId: 1 }],
		[{ matchId: 1 }],
	];
	const [, failed] = yield* Effect.partition(
		indexes.map(([keys, options]) =>
			database.run((db) =>
				db.collection(TRACE_EVENTS).createIndex(keys, options ?? {})
			)
		),
		(createIndex) => createIndex,
		{ concurrency: "unbounded" }
	);
	if (failed.length > 0) {
		yield* Effect.logWarning(
			`Renown could not create ${failed.length} trace indexes`
		);
	}
});

// The API's own request events come in on every request: they are written
// in batches, never on the request's path. A batch that fails is dropped
// with one warning; a full queue drops its oldest events.
const BATCH_SIZE = 100;
const FLUSH_MS = 2000;
const QUEUE_MAX = 5000;
const STEAM_CACHE_MAX = 10_000;

const queue: TraceEvent[] = [];
const steamIdOfUser = new Map<string, string | null>();
let timer: ReturnType<typeof setTimeout> | null = null;
let flushing: Promise<void> | null = null;

/** Queues an event for the next batch write. */
export function queueTraceEvent(event: TraceEvent): void {
	if (queue.length >= QUEUE_MAX) {
		queue.shift();
	}
	queue.push(event);
	if (queue.length >= BATCH_SIZE) {
		void flushTraceQueue();
	} else if (!timer) {
		timer = setTimeout(() => void flushTraceQueue(), FLUSH_MS);
		timer.unref?.();
	}
}

/** Adds the Steam id of each signed-in user's account, from a small cache. */
async function addSteamIds(db: Db, events: TraceEvent[]): Promise<void> {
	const unknown = [
		...new Set(
			events
				.filter((event) => event.userId && !event.steamId)
				.map((event) => event.userId as string)
				.filter((userId) => !steamIdOfUser.has(userId))
		),
	];
	if (unknown.length > 0) {
		const accounts = await db
			.collection("account")
			.find({
				providerId: "steam",
				userId: { $in: unknown.flatMap(storedUserIds) },
			})
			.limit(unknown.length * 2)
			.toArray();
		if (steamIdOfUser.size > STEAM_CACHE_MAX) {
			steamIdOfUser.clear();
		}
		for (const userId of unknown) {
			steamIdOfUser.set(userId, null);
		}
		for (const account of accounts) {
			if (typeof account.accountId === "string") {
				steamIdOfUser.set(String(account.userId), account.accountId);
			}
		}
	}
	for (const event of events) {
		const steamId = event.userId ? steamIdOfUser.get(event.userId) : null;
		if (steamId && !event.steamId) {
			event.steamId = steamId;
		}
	}
}

/**
 * The event as stored: its own id (searches merge their rows by it) and none
 * of its unset fields, which MongoDB would keep as null.
 */
function compact(event: TraceEvent): TraceEvent & { _id: ObjectId } {
	return {
		_id: new ObjectId(),
		...Object.fromEntries(
			Object.entries(event).filter(([, value]) => value !== undefined)
		),
	} as TraceEvent & { _id: ObjectId };
}

/** Writes the queued events now. */
export function flushTraceQueue(): Promise<void> {
	if (timer) {
		clearTimeout(timer);
		timer = null;
	}
	if (flushing || queue.length === 0) {
		return flushing ?? Promise.resolve();
	}
	const batch = queue.splice(0, BATCH_SIZE);
	const db = client as unknown as Db;
	flushing = addSteamIds(db, batch)
		.catch(() => undefined)
		.then(() =>
			db.collection<TraceEvent>(TRACE_EVENTS).insertMany(batch.map(compact), {
				ordered: false,
			})
		)
		.then(() => undefined)
		.catch((error: unknown) => {
			console.warn(
				`Renown dropped ${batch.length} trace events: ${
					error instanceof Error ? error.message : String(error)
				}`
			);
		})
		.finally(() => {
			flushing = null;
			if (queue.length > 0) {
				void flushTraceQueue();
			}
		});
	return flushing;
}

/** Writes events now (reports, site errors, game batches). */
export async function insertTraceEvents(
	db: Db,
	events: TraceEvent[]
): Promise<void> {
	if (events.length > 0) {
		await addSteamIds(db, events).catch(() => undefined);
		await db
			.collection<TraceEvent>(TRACE_EVENTS)
			.insertMany(events.map(compact), { ordered: false });
	}
}

/** The filters of a staff search besides its id. */
export interface TraceFilters {
	from: Date;
	kinds?: TraceKind[];
	levels?: TraceLevel[];
	limit: number;
	serverId?: string;
	to: Date;
}

/** A stored event as the staff page reads it. */
export type TraceRow = Omit<TraceEvent, "at"> & { at: string; id: string };

function toRow(document: Document): TraceRow {
	const { _id, at, ...rest } = document;
	return {
		...(rest as Omit<TraceEvent, "at">),
		at: at instanceof Date ? at.toISOString() : String(at),
		id: String(_id),
	};
}

function baseFilter(filters: TraceFilters): Filter<Document> {
	return {
		at: { $gte: filters.from, $lte: filters.to },
		...(filters.kinds?.length ? { kind: { $in: filters.kinds } } : {}),
		...(filters.levels?.length ? { level: { $in: filters.levels } } : {}),
		...(filters.serverId ? { serverId: filters.serverId } : {}),
	};
}

/** Runs each filter, merges the rows newest first, each event once. */
async function findAll(
	db: Db,
	filters: TraceFilters,
	matches: Filter<Document>[]
): Promise<Document[]> {
	const base = baseFilter(filters);
	const lists = await Promise.all(
		matches.map((match) =>
			db
				.collection(TRACE_EVENTS)
				.find({ ...base, ...match })
				.sort({ at: -1 })
				.limit(filters.limit)
				.toArray()
		)
	);
	const seen = new Set<string>();
	return lists
		.flat()
		.filter((document) => {
			const id = String(document._id);
			return seen.has(id) ? false : (seen.add(id), true);
		})
		.sort((left, right) => +right.at - +left.at)
		.slice(0, filters.limit);
}

/** How much of the match is shown after a report or an error in it. */
const MATCH_AFTER_MS = 2 * 60_000;

/** True for an event the filters besides the time let through. */
function isAskedFor(event: Document, filters: TraceFilters): boolean {
	return (
		(!filters.kinds?.length || filters.kinds.includes(event.kind)) &&
		(!filters.levels?.length || filters.levels.includes(event.level)) &&
		(!filters.serverId || filters.serverId === event.serverId)
	);
}

/** The user ids of the site accounts a Steam id signed in to. */
async function userIdsOfSteam(db: Db, steamId: string): Promise<string[]> {
	const accounts = await db
		.collection("account")
		.find({ accountId: steamId, providerId: "steam" })
		.limit(4)
		.toArray();
	return accounts.map((account) => String(account.userId));
}

/**
 * The events behind a search. A report or a site error brings the requests
 * and the match it names; a Steam id brings everything of that player and
 * of the site account it signs in to; no id lists the newest events.
 */
export async function searchTrace(
	db: Db,
	query: TraceQuery | null,
	filters: TraceFilters
): Promise<TraceRow[]> {
	if (!query) {
		return (await findAll(db, filters, [{}])).map(toRow);
	}
	if (query.type === "steam") {
		const userIds = await userIdsOfSteam(db, query.value);
		const matches: Filter<Document>[] = [{ steamId: query.value }];
		if (userIds.length > 0) {
			matches.push({ userId: { $in: userIds } });
		}
		return (await findAll(db, filters, matches)).map(toRow);
	}
	if (query.type === "match") {
		return (await findAll(db, filters, [{ matchId: query.value }])).map(toRow);
	}
	if (query.type === "request") {
		return (
			await findAll(db, filters, [
				{ requestId: query.value },
				{ requestIds: query.value },
			])
		).map(toRow);
	}
	const field = query.type === "report" ? "reportId" : "errorId";
	// Found whatever the filters are: they choose what is shown of the links.
	const { from, limit, to } = filters;
	const heads = await findAll(db, { from, limit, to }, [
		{ [field]: query.value },
	]);
	const requestIds = [
		...new Set(heads.flatMap((head) => (head.requestIds as string[]) ?? [])),
	];
	const linked: Filter<Document>[] = [{ [field]: query.value }];
	if (requestIds.length > 0) {
		linked.push({ requestId: { $in: requestIds } });
	}
	for (const head of heads) {
		if (typeof head.errorId === "string") {
			linked.push({ errorId: head.errorId });
		}
		if (typeof head.matchId === "string") {
			// A match can go on for an hour more. What led here matters, and only
			// the newest events fit.
			const until = Math.min(+to, +head.at + MATCH_AFTER_MS);
			linked.push({
				at: { $gte: from, $lte: new Date(until) },
				matchId: head.matchId,
			});
		}
	}
	const shown = heads.filter((head) => isAskedFor(head, filters));
	const ids = new Set(shown.map((head) => String(head._id)));
	const others = (await findAll(db, filters, linked)).filter(
		(row) => !ids.has(String(row._id))
	);
	return [...shown, ...others.slice(0, limit - shown.length)]
		.sort((left, right) => +right.at - +left.at)
		.map(toRow);
}
