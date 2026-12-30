import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireGameServer,
	requireJson,
	route,
} from "../http";
import { Database } from "../services/database";
import { reportOnce } from "../tickets/site-report";
import { createTicket } from "../tickets/ticket-store";
import {
	newTraceId,
	scrub,
	scrubText,
	type TraceEvent,
} from "../trace/trace-model";
import { gameReportSchema, gameTraceSchema } from "../trace/trace-schemas";
import { insertTraceEvents } from "../trace/trace-store";
import { CLOCK_SKEW_MS, NO_STORE } from "./game-server-shared";

// What the game servers send so staff can trace a player's problem
// (trace/trace-store.ts), with the sync token:
//
//   POST /api/renown/server-trace    a batch of the plugin's events (match
//       start and end, waves, rewards, mastery and contract progress, queue
//       joins, MOTD sign-ins) and the new lines of SourceMod's error and
//       crash logs. The plugin sends one every few seconds and at map end;
//       an event older than a day or from the future is dropped.
//   POST /api/renown/server-report   a player's !report in game. Answers the
//       report id the plugin shows the player, and the ticket it opened
//       (the player reads staff answers on their account page). Sent again
//       with its id after a lost answer, it is the same report and ticket.

const DAY_MS = 24 * 60 * 60_000;

function build(value: { commit?: string; version?: string } | undefined) {
	return value?.commit || value?.version
		? {
				build: {
					...(value.commit ? { commit: value.commit } : {}),
					...(value.version ? { version: value.version } : {}),
				},
			}
		: {};
}

/** A SourceMod log line's level: crashes and plugin errors are errors. */
function lineLevel(file: string, text: string): "error" | "warn" {
	return file.startsWith("errors_") ||
		/crash|exception|accelerator|native .* reported/i.test(text)
		? "error"
		: "warn";
}

/**
 * The batch's run for an event or a line that names none, unless its own map
 * is another one: a run id is the map and the time it started.
 */
function batchMatchId(
	batch: { matchId?: string },
	map: string | undefined
): string | undefined {
	return map === undefined || batch.matchId?.startsWith(`${map}-`)
		? batch.matchId
		: undefined;
}

export function registerTraceGameRoutes(app: Hono<AppEnv>): void {
	app.post(
		"/api/renown/server-trace",
		route(
			Effect.fn("POST /api/renown/server-trace")(function* (c) {
				const gameServers = yield* requireGameServer(
					c,
					"Trace endpoint is not configured"
				);
				yield* requireJson(c, "Trace batch must be JSON");
				const batch = yield* decode(
					gameTraceSchema,
					yield* jsonBody(c),
					400,
					"Invalid trace batch"
				);
				if (!gameServers.isKnown(batch.serverId)) {
					return yield* refuse(403, "Invalid trace server");
				}
				const now = yield* Clock.currentTimeMillis;
				const source = batch.plugin === "aot" ? "aot-plugin" : "renown-plugin";
				const events: TraceEvent[] = [];
				for (const event of batch.events) {
					const at = event.at * 1000;
					if (at < now - DAY_MS || at > now + CLOCK_SKEW_MS) {
						continue;
					}
					const data = event.data
						? (scrub(event.data) as Record<string, unknown>)
						: undefined;
					events.push({
						at: new Date(at),
						...build(batch.build),
						...(data && Object.keys(data).length > 0 ? { data } : {}),
						event: event.event,
						kind: "game",
						level: event.level ?? "info",
						map: event.map ?? batch.map,
						matchId: event.matchId ?? batchMatchId(batch, event.map),
						message: event.message ? scrubText(event.message, 1000) : undefined,
						serverId: batch.serverId,
						source,
						steamId: event.steamId,
					});
				}
				for (const line of batch.lines) {
					events.push({
						at: new Date(now),
						...build(batch.build),
						data: { file: line.file },
						event: line.file.startsWith("errors_") ? "plugin_error" : "log",
						kind: "sm-log",
						level: lineLevel(line.file, line.text),
						map: line.map ?? batch.map,
						matchId: batchMatchId(batch, line.map),
						message: scrubText(line.text, 1000),
						serverId: batch.serverId,
						source,
					});
				}
				const database = yield* Database;
				yield* database
					.run((db) => insertTraceEvents(db, events))
					.pipe(orUnavailable("Trace store is not available right now"));
				return c.json({ kept: events.length }, 200, NO_STORE);
			})
		)
	);

	app.post(
		"/api/renown/server-report",
		route(
			Effect.fn("POST /api/renown/server-report")(function* (c) {
				const gameServers = yield* requireGameServer(
					c,
					"Report endpoint is not configured"
				);
				yield* requireJson(c, "Report must be JSON");
				const report = yield* decode(
					gameReportSchema,
					yield* jsonBody(c),
					400,
					"Invalid report"
				);
				if (!gameServers.isKnown(report.serverId)) {
					return yield* refuse(403, "Invalid report server");
				}
				const now = yield* Clock.currentTimeMillis;
				const reportId = newTraceId("R");
				// The merc's own, so one merc's id never finds another's report.
				const sentId = report.id ? `${report.steamId}-${report.id}` : undefined;
				const text = report.text?.trim() ? report.text : "(no text)";
				const event: TraceEvent = {
					at: new Date(now),
					...build(report.build),
					data: {
						...(report.name ? { name: scrubText(report.name, 64) } : {}),
						...(report.wave === undefined ? {} : { wave: report.wave }),
					},
					event: "game_report",
					kind: "report",
					level: "warn",
					map: report.map,
					matchId: report.matchId,
					message: report.text ? scrubText(report.text, 500) : "(no text)",
					reportId,
					serverId: report.serverId,
					source: "renown-plugin",
					steamId: report.steamId,
				};
				const database = yield* Database;
				const ticket = yield* database
					.run((db) =>
						reportOnce(db, { id: sentId, text, userId: null }, now, async () => {
							await insertTraceEvents(db, [event]);
							return await createTicket(
								db,
								{
									map: report.map,
									matchId: report.matchId,
									messageId: sentId,
									reporterName: report.name,
									reportId,
									sentId,
									server: report.serverId,
									source: "game",
									steamId: report.steamId,
									text,
								},
								[],
								now
							);
						})
					)
					.pipe(orUnavailable("Reports are not available right now"));
				return c.json(
					{ reportId: ticket.reportId, ticket: ticket._id },
					201,
					NO_STORE
				);
			})
		)
	);
}
