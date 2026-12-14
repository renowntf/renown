import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import type { z } from "zod";

import {
	type AppContext,
	type AppEnv,
	decode,
	orUnavailable,
	refuse,
	route,
} from "../http";
import { clientIp } from "../lib/client-ip";
import { isForeignSite } from "../own-site";
import { Auth } from "../services/auth";
import { Database } from "../services/database";
import { requestIdOf } from "../trace/trace-drain";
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
//       guest or signed in, with the page's context. Answers its report id.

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
				const report = yield* decode(
					siteReportSchema,
					yield* textBody(c),
					400,
					"Write a few words about what went wrong"
				);
				const userId = yield* ownUserId(c);
				const now = yield* Clock.currentTimeMillis;
				if (!reportLimiter.allow(userId ?? clientIp(c), now)) {
					return yield* refuse(
						429,
						"You sent several reports just now. Try again in a few minutes.",
						NO_STORE
					);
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
				const database = yield* Database;
				yield* database
					.run((db) => insertTraceEvents(db, [event]))
					.pipe(orUnavailable("Reports are not available right now"));
				return c.json({ reportId }, 201, NO_STORE);
			})
		)
	);
}
