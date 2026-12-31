import {
	EVENT_READY,
	EVENT_RESET,
	eventTopicAccess,
	parseEventTopics,
	type RenownStreamEvent,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Hono } from "hono";
import { streamSSE } from "hono/streaming";

import { staffOfSession } from "../admin-access";
import { type BusEvent, eventBus } from "../events";
import { resolveTopics } from "../events/access";
import { admitStream, streamTuning } from "../events/streams";
import { type AppEnv, orUnavailable, refuse, route, runtime } from "../http";
import { clientIp } from "../lib/client-ip";
import { readStaffStep } from "../second-step-guard";
import { Auth } from "../services/auth";
import { Database } from "../services/database";
import { findSteamIdForUser } from "../store";

// The live event stream (game-data events.ts): one Server-Sent Events
// stream per tab, for the topics it asks for. A reconnect resumes with
// Last-Event-ID (or `lastEventId=` when the tab opens a new stream for new
// topics); a comment every 25 s keeps proxies from closing it. A stream
// ends when the tab goes, when a write to it fails, when the same tab opens a
// new one, when its merc is no longer a member of a party it follows, or when
// the sign-in it was opened with has ended; its bus listener and its place in
// the limits go with it.

const TAB = /^[A-Za-z0-9_-]{1,64}$/;
const KEEPALIVE = ": keepalive\n\n";

function lastIdOf(
	header: string | undefined,
	query: string | undefined
): number | null {
	const value = Number(header ?? query ?? "");
	return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/** A message of the stream itself (`stream.ready`), not of a topic. */
function ownMessage(type: string, data: unknown): string {
	return JSON.stringify({
		data,
		id: "",
		topic: "",
		type,
	} satisfies RenownStreamEvent);
}

/** Who a stream is for: its session, and whether that is an admin's. The role
 * and the second step are read only for a staff topic, as on the admin
 * routes. */
const readFollower = Effect.fnUntraced(function* (
	headers: Headers,
	topics: readonly string[]
) {
	const session = yield* (yield* Auth).session(headers);
	const isStaff =
		session !== null &&
		topics.some((topic) => eventTopicAccess(topic) === "staff") &&
		staffOfSession(session)?.role === "admin" &&
		(yield* readStaffStep(session, session.user.id)) === null;
	return { isStaff, session };
});

export function registerEventRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/events",
		route(
			Effect.fn("GET /api/renown/events")(function* (c) {
				const topics = parseEventTopics(c.req.query("topics"));
				if (!topics) {
					return yield* refuse(400, "Unknown or too many topics");
				}
				const { isStaff, session } = yield* readFollower(
					c.req.raw.headers,
					topics
				);
				const steamId = session
					? yield* findSteamIdForUser(session.user.id)
					: undefined;
				const database = yield* Database;
				const resolve = database
					.run((db) =>
						resolveTopics(db, topics, steamId, {
							isStaff,
							userId: session?.user.id,
						})
					)
					.pipe(orUnavailable("Live updates are not available right now"));
				const asked = yield* resolve;
				if (!(asked instanceof Map)) {
					return yield* refuse(asked.status, asked.error);
				}
				const address = clientIp(c);
				const owner = session ? session.user.id : `guest:${address}`;
				const tab = c.req.query("tab");
				const finished = Promise.withResolvers<void>();
				let closed = false;
				const close = () => {
					closed = true;
					finished.resolve();
				};
				const release = admitStream({
					address,
					close,
					owner,
					steamId,
					tab: tab && TAB.test(tab) ? `${owner}|${tab}` : null,
					topics: [...asked.keys()],
				});
				if (!release) {
					return yield* refuse(429, "Too many live streams open", {
						"Retry-After": "30",
					});
				}
				// A merc may stop being a member during the check above. From here
				// on that closes the stream, so one more look leaves no gap.
				const resolved = topics.some(
					(topic) => eventTopicAccess(topic) === "member"
				)
					? yield* resolve.pipe(Effect.onError(() => Effect.sync(release)))
					: asked;
				if (!(resolved instanceof Map)) {
					release();
					return yield* refuse(resolved.status, resolved.error);
				}
				const afterId = lastIdOf(
					c.req.header("last-event-id"),
					c.req.query("lastEventId")
				);
				// A stream outlives the request's one look at the session, so it
				// looks again, each time with new headers: the answer is kept per
				// headers. When that read fails, nothing is known: it goes on.
				const cookies = [...c.req.raw.headers];
				const signInStands = Effect.suspend(() =>
					readFollower(new Headers(cookies), topics)
				).pipe(
					Effect.map(
						(now) =>
							now.session?.user.id === session?.user.id &&
							now.isStaff === isStaff
					),
					Effect.catchCause(() => Effect.succeed(true))
				);
				c.header("X-Accel-Buffering", "no");
				c.header("Cache-Control", "no-store");
				return streamSSE(c, async (stream) => {
					stream.onAbort(close);
					// Events are written one after another, in order. A write that
					// fails means the reader is gone: the stream ends.
					let writing = Promise.resolve();
					const write = (job: () => Promise<unknown>) => {
						writing = writing.then(job).then(() => undefined, close);
					};
					const send = (event: BusEvent) => {
						const message: RenownStreamEvent = {
							data: event.data,
							id: String(event.id),
							topic: resolved.get(event.topic) ?? event.topic,
							type: event.type,
						};
						write(() =>
							stream.writeSSE({ data: JSON.stringify(message), id: message.id })
						);
					};
					let subscription: { unsubscribe(): void } | null = null;
					const heartbeat = setInterval(
						() => write(() => stream.write(KEEPALIVE)),
						streamTuning.heartbeatMs
					);
					const signInCheck = setInterval(async () => {
						if (session && !(await runtime.runPromise(signInStands))) {
							close();
						}
					}, streamTuning.signInMs);
					try {
						const startId = eventBus().lastId;
						await stream.writeSSE({
							data: ownMessage(EVENT_READY, {
								lastId: String(startId),
								topics,
							}),
							// A new stream has its place from the start: a browser that
							// loses it before the first event comes back to here.
							...(afterId === null ? { id: String(startId) } : {}),
							retry: 3000,
						});
						if (closed) {
							return;
						}
						const opened = eventBus().subscribe([...resolved.keys()], send, {
							afterId: afterId ?? startId,
						});
						subscription = opened;
						if (!opened.resumed) {
							write(() =>
								stream.writeSSE({ data: ownMessage(EVENT_RESET, null) })
							);
						}
						await finished.promise;
					} finally {
						clearInterval(heartbeat);
						clearInterval(signInCheck);
						subscription?.unsubscribe();
						release();
					}
				});
			})
		)
	);
}
