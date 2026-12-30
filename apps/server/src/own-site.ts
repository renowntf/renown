import { env } from "@renown/env/server";
import type { Context, MiddlewareHandler } from "hono";

import type { ErrorAnswer } from "./errors";
import { UNSUBSCRIBE_PATH } from "./mail/unsubscribe-link";

// Requests another site makes a player's browser send. The session cookie
// travels with them (it is SameSite=None so the in-game window keeps it), so
// every route that changes something must know who asked. A browser names the
// page behind a request in `Origin`, or says in `Sec-Fetch-Site` that it came
// from another site (an image tag, for one). Game servers, the Discord bot and
// webhooks send neither, so they pass.

const PRIVATE = { "Cache-Control": "private, no-store" } as const;
const CHANGES = new Set(["DELETE", "PATCH", "POST", "PUT"]);
/**
 * Paths any page may post to, because neither goes by the session cookie:
 * - the browser error catcher of our other sites (aot.titan.tf, the docs)
 *   sends its reports to the first; the route reads no session for another
 *   site (routes/trace.ts);
 * - a mail app posts to the second from its own page when a player presses
 *   its unsubscribe button. The signed token in the link says whose monthly
 *   report goes off, and nothing else can change (routes/mail.ts).
 */
const OPEN_PATHS = new Set(["/api/renown/trace/client", UNSUBSCRIBE_PATH]);

/**
 * True when another site's page sent this request. The portal's origin and
 * this API's own host are home; `Origin: null` (a sandboxed frame, a data:
 * page) is not.
 */
export function isForeignSite(c: Context): boolean {
	const origin = c.req.header("origin");
	if (origin === undefined || origin === "") {
		return c.req.header("sec-fetch-site") === "cross-site";
	}
	if (origin === new URL(env.CORS_ORIGIN).origin) {
		return false;
	}
	return !(
		URL.canParse(origin) && new URL(origin).host === c.req.header("host")
	);
}

/**
 * Refuses every change another site's page asks for. Better Auth checks its
 * own routes (/api/auth) against its trusted origins. GET routes that change
 * or extend state (the queue ticket) still call requireOwnSite themselves.
 */
export const ownSiteChangesOnly: MiddlewareHandler = async (c, next) => {
	if (
		CHANGES.has(c.req.method) &&
		!c.req.path.startsWith("/api/auth/") &&
		!OPEN_PATHS.has(c.req.path) &&
		isForeignSite(c)
	) {
		return c.json(
			{ error: "Changes come from Renown only" } satisfies ErrorAnswer,
			403,
			PRIVATE
		);
	}
	await next();
};
