import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { MiddlewareHandler } from "hono";
import {
	describeAgent,
	REQUEST_ID,
	scrub,
	scrubText,
	type TraceEvent,
	type TraceLevel,
} from "./trace-model";
import { queueTraceEvent } from "./trace-store";

// The API's side of tracing: one request id per request, sent back in the
// `x-request-id` header and in every log line, and each request's wide event
// (evlog) kept in the trace store, so a player's report finds the request
// behind it and its stack.

/** The commit this API build was made from (build-stamp.txt, git archive). */
function readBuild(): { commit?: string; version?: string } {
	for (const file of [
		join(process.cwd(), "apps/server/build-stamp.txt"),
		join(process.cwd(), "build-stamp.txt"),
	]) {
		if (!existsSync(file)) {
			continue;
		}
		const match = /^([0-9a-f]{40}) (\d{9,11})$/.exec(
			readFileSync(file, "utf8").trim()
		);
		if (match?.[1] && match[2]) {
			const day = new Date(Number(match[2]) * 1000).toISOString().slice(0, 10);
			return { commit: match[1], version: day.replaceAll("-", ".") };
		}
	}
	return {};
}

export const API_BUILD = readBuild();

/**
 * Gives each request one id: the caller's `x-request-id` when it is a sane
 * one, else a fresh UUID. evlog reads the same header, so its wide event and
 * every line it logs carry the id; the answer carries it back.
 */
export const requestIdMiddleware: MiddlewareHandler = async (c, next) => {
	const sent = c.req.header("x-request-id");
	const id = sent && REQUEST_ID.test(sent) ? sent : crypto.randomUUID();
	if (sent !== id) {
		try {
			c.req.raw.headers.set("x-request-id", id);
		} catch {
			// A frozen request: evlog makes its own id, the answer still has ours.
		}
	}
	await next();
	try {
		c.res.headers.set("x-request-id", id);
	} catch {
		c.res = new Response(c.res.body, c.res);
		c.res.headers.set("x-request-id", id);
	}
};

// Answers of these paths are not kept when they succeed: polls, streams and
// game server pings that come every few seconds and say nothing new.
const QUIET = [
	/^\/api\/renown\/server-heartbeat$/,
	/^\/api\/renown\/server-live/,
	/^\/api\/renown\/live/,
	/^\/api\/renown\/watch/,
	/^\/api\/renown\/events/,
	/^\/api\/renown\/activity$/,
	/^\/api\/renown\/party\/look$/,
	/^\/api\/renown\/chat\/stream/,
	/^\/api\/renown\/openapi\.json$/,
	/^\/api\/renown\/trace\//,
	/^\/api\/renown\/admin\/trace/,
];

// Fields of a wide event that are kept as fields of their own or never.
const OWN_FIELDS = new Set([
	"auth",
	"commitHash",
	"duration",
	"durationMs",
	"environment",
	"error",
	"headers",
	"level",
	"method",
	"path",
	"region",
	"requestId",
	"requestLogs",
	"service",
	"session",
	"status",
	"timestamp",
	"user",
	"userAgent",
	"version",
]);

function text(value: unknown, max = 200): string | undefined {
	return typeof value === "string" && value.length > 0
		? scrubText(value, max)
		: undefined;
}

/**
 * A wide event as a trace event, or null when it is not kept. One that went
 * wrong also names the browser and device of its user agent; the plugins and
 * other programs that call the API have none to name.
 */
export function traceOfWideEvent(
	event: Record<string, unknown>,
	agent?: string
): TraceEvent | null {
	const path = typeof event.path === "string" ? event.path : "";
	const status = typeof event.status === "number" ? event.status : undefined;
	const level: TraceLevel =
		event.level === "error" || (status ?? 0) >= 500
			? "error"
			: event.level === "warn" || (status ?? 0) >= 400
				? "warn"
				: "info";
	if (
		event.method === "OPTIONS" ||
		(level === "info" && QUIET.some((quiet) => quiet.test(path)))
	) {
		return null;
	}
	const user = event.user as { id?: unknown } | undefined;
	const error = event.error as
		| { message?: unknown; name?: unknown; stack?: unknown }
		| undefined;
	const extra: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(event)) {
		if (!OWN_FIELDS.has(key)) {
			extra[key] = value;
		}
	}
	const data = scrub(extra) as Record<string, unknown>;
	const logs = Array.isArray(event.requestLogs)
		? event.requestLogs
				.slice(0, 20)
				.map((entry) => text((entry as { message?: unknown }).message, 300))
				.filter(Boolean)
		: [];
	if (logs.length > 0) {
		data.logs = logs;
	}
	const at = Date.parse(String(event.timestamp));
	return {
		at: Number.isFinite(at) ? new Date(at) : new Date(),
		build: API_BUILD,
		...(level !== "info" && agent?.startsWith("Mozilla/")
			? { client: describeAgent(agent) }
			: {}),
		...(Object.keys(data).length > 0 ? { data } : {}),
		...(typeof event.durationMs === "number"
			? { durationMs: Math.round(event.durationMs) }
			: {}),
		event: "request",
		kind: "api",
		level,
		...(error
			? {
					message: text(error.message, 1000) ?? text(error.name),
					stack: text(error.stack, 8000),
				}
			: {}),
		method: text(event.method, 10),
		path: text(path, 300),
		requestId: text(event.requestId, 64),
		source: "renown-server",
		status,
		...(typeof user?.id === "string" ? { userId: user.id } : {}),
	};
}

/** The evlog drain: each kept wide event goes to the trace store. */
export function traceDrain(context: {
	event: Record<string, unknown>;
	headers?: Record<string, string>;
}): void {
	try {
		const trace = traceOfWideEvent(
			context.event,
			context.headers?.["user-agent"]
		);
		if (trace) {
			queueTraceEvent(trace);
		}
	} catch {
		// Tracing never breaks a request.
	}
}
