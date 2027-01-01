import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import type { z } from "zod";

import {
	type AppContext,
	type AppEnv,
	decode,
	orUnavailable,
	refuse,
	requestIdOf,
	route,
} from "../http";
import { clientIp } from "../lib/client-ip";
import { isForeignSite } from "../own-site";
import { Auth } from "../services/auth";
import { Database } from "../services/database";
import { findSteamIdForUser } from "../store";
import { reportOnce } from "../tickets/site-report";
import {
	checkFiles,
	filesOfForm,
	type IncomingFile,
} from "../tickets/ticket-files";
import { createTicket } from "../tickets/ticket-store";
import { createLimiter } from "../trace/trace-limits";
import {
	describeAgent,
	newTraceId,
	scrubText,
	type TraceCrumb,
	type TraceEvent,
} from "../trace/trace-model";
import { clientErrorSchema, siteReportSchema } from "../trace/trace-schemas";
import { insertTraceEvents } from "../trace/trace-store";

// What the site sends so staff can trace a player's problem
// (trace/trace-store.ts):
//
//   POST /api/renown/trace/client   a browser error caught on renown.tf, its
//       docs or aot.titan.tf: message, stack, page, build, browser and the
//       player's last steps. Sent with sendBeacon as text, so other sites of
//       ours may send it too (own-site.ts lets this one path through); the
//       session is read only when the page is Renown's own. Answers 204.
//   POST /api/renown/reports        a player's report from the report form,
//       guest or signed in, with the page's context, as JSON or as a form
//       with screenshots and logs (`report` and `files`). It also opens a
//       ticket (tickets/ticket-store.ts). Answers the report id and the
//       ticket number. Sent again with the same `id` (UUID), it is the same
//       report and the same ticket (tickets/site-report.ts).

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

/** Errors one browser may send: a page in an error loop stops here. */
const errorLimiter = createLimiter(20, 60_000);
/** Reports one player or address may send. */
const reportLimiter = createLimiter(5, 10 * 60_000);

/** Forgets the limiters (tests). */
export function clearTraceLimiters(): void {
	errorLimiter.clear();
	reportLimiter.clear();
}

/** The body as JSON whatever its content type (sendBeacon sends text). */
function textBody(c: AppContext): Effect.Effect<unknown> {
	return Effect.promise(() =>
		c.req
			.text()
			.then((body) => JSON.parse(body) as unknown)
			.catch(() => null)
	);
}

/** A report as JSON, or as a form with its JSON in `report` and files. */
function reportBody(
	c: AppContext
): Effect.Effect<{ files: IncomingFile[]; report: unknown }> {
	const type = c.req.header("content-type")?.toLowerCase() ?? "";
	if (!type.startsWith("multipart/form-data")) {
		return textBody(c).pipe(Effect.map((report) => ({ files: [], report })));
	}
	return Effect.promise(async () => {
		const form = await c.req.raw.formData().catch(() => null);
		if (!form) {
			return { files: [], report: null };
		}
		let report: unknown = null;
		try {
			report = JSON.parse(String(form.get("report") ?? "null"));
		} catch {
			report = null;
		}
		return { files: await filesOfForm(form), report };
	});
}

/** The signed-in user id, only for a request from Renown's own pages. */
const ownUserId = Effect.fnUntraced(function* (c: AppContext) {
	if (isForeignSite(c)) {
		return;
	}
	const auth = yield* Auth;
	const session = yield* auth.session(c.req.raw.headers);
	return session?.user.id;
});

type Context = z.output<typeof clientErrorSchema>["client"];

function clientFields(c: AppContext, client: Context) {
	const agent = client?.ua ?? c.req.header("user-agent") ?? "";
	return {
		...describeAgent(agent),
		...(client?.lang ? { lang: client.lang } : {}),
		...(client?.theme ? { theme: client.theme } : {}),
		...(client?.viewport ? { viewport: client.viewport } : {}),
		ua: scrubText(agent, 300),
	};
}

function crumbs(list: TraceCrumb[] | undefined): TraceCrumb[] | undefined {
	return list?.map((crumb) => ({
		at: crumb.at,
		text: scrubText(crumb.text, 300),
		type: crumb.type,
	}));
}

function buildFields(build: { commit?: string; version?: string } | undefined) {
	return build?.commit || build?.version
		? {
				build: {
					...(build.commit ? { commit: build.commit } : {}),
					...(build.version ? { version: build.version } : {}),
				},
			}
		: {};
}

export function registerTraceRoutes(app: Hono<AppEnv>): void {
	app.post(
		"/api/renown/trace/client",
		route(
			Effect.fn("POST /api/renown/trace/client")(function* (c) {
				const now = yield* Clock.currentTimeMillis;
				if (!errorLimiter.allow(clientIp(c), now)) {
					return c.body(null, 204, NO_STORE);
				}
				const report = yield* decode(
					clientErrorSchema,
					yield* textBody(c),
					400,
					"Invalid error report"
				);
				const userId = yield* ownUserId(c);
				const event: TraceEvent = {
					at: new Date(now),
					breadcrumbs: crumbs(report.breadcrumbs),
					...buildFields(report.build),
					client: clientFields(c, report.client),
					errorId: report.errorId,
					event: report.kind,
					kind: "web",
					level: "error",
					message: scrubText(report.message, 2000),
					path: report.route ? scrubText(report.route, 300) : undefined,
					requestId: requestIdOf(c),
					requestIds: report.requestIds,
					source: report.source,
					stack: report.stack ? scrubText(report.stack, 16_000) : undefined,
					...(report.url ? { data: { url: scrubText(report.url, 600) } } : {}),
					...(userId ? { userId } : {}),
				};
				const database = yield* Database;
				yield* database
					.run((db) => insertTraceEvents(db, [event]))
					.pipe(orUnavailable("Error reports are not available right now"));
				return c.body(null, 204, NO_STORE);
			})
		)
	);

	app.post(
		"/api/renown/reports",
		route(
			Effect.fn("POST /api/renown/reports")(function* (c) {
				const userId = yield* ownUserId(c);
				const now = yield* Clock.currentTimeMillis;
				const sender = userId ?? clientIp(c);
				const tooMany = refuse(
					429,
					"You sent several reports just now. Try again in a few minutes.",
					NO_STORE
				);
				// Before the report and its files are read, which can be large.
				if (reportLimiter.full(sender, now)) {
					return yield* tooMany;
				}
				const sent = yield* reportBody(c);
				const report = yield* decode(
					siteReportSchema,
					sent.report,
					400,
					"Write a few words about what went wrong"
				);
				const files = checkFiles(sent.files);
				if (!files.ok) {
					return yield* refuse(400, files.error, NO_STORE);
				}
				if (!reportLimiter.allow(sender, now)) {
					return yield* tooMany;
				}
				const reportId = newTraceId("R");
				const event: TraceEvent = {
					at: new Date(now),
					breadcrumbs: crumbs(report.breadcrumbs),
					...buildFields(report.build),
					client: clientFields(c, report.client),
					data: {
						category: report.category,
						...(report.url ? { url: scrubText(report.url, 600) } : {}),
					},
					...(report.errorId ? { errorId: report.errorId } : {}),
					event: "site_report",
					kind: "report",
					level: "warn",
					...(report.matchId ? { matchId: report.matchId } : {}),
					message: scrubText(report.text, 2000),
					path: report.route ? scrubText(report.route, 300) : undefined,
					reportId,
					requestId: requestIdOf(c),
					requestIds: report.requestIds,
					source: "renown-web",
					...(userId ? { userId } : {}),
				};
				const steamId = userId ? yield* findSteamIdForUser(userId) : undefined;
				const database = yield* Database;
				const ticket = yield* database
					.run((db) =>
						reportOnce(
							db,
							{ id: report.id, text: report.text, userId: userId ?? null },
							now,
							async () => {
								await insertTraceEvents(db, [event]);
								return await createTicket(
									db,
									{
										category: report.category,
										errorId: report.errorId,
										map: report.map,
										matchId: report.matchId,
										messageId: report.id,
										reportId,
										sentId: report.id,
										server: report.server,
										source: "site",
										steamId: steamId ?? null,
										text: report.text,
										userId: userId ?? null,
										when: report.when,
									},
									files.files,
									now
								);
							}
						)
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
