import { createHash } from "node:crypto";

import { client } from "@renown/db";
import { env } from "@renown/env/server";
import type { GenericEndpointContext } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { z } from "zod";

import {
	motdDestination,
	steamFailureOutcome,
	withMotdFlag,
} from "./steam-openid-verify";
import { signInSteamUser } from "./steam-user";

// MOTD sign-in: a merc who opens a Renown page in TF2's MOTD window lands on
// the site signed in as their own Steam account.
//
// The game server asks the API for a ticket with its sync token (POST
// /api/renown/motd-ticket, apps/server routes/game-server.ts): 72 random
// characters, bound to the merc's SteamID and a page, good for 60 seconds,
// with only its SHA-256 kept. The plugin opens
//   <api>/api/auth/steam/motd#<ticket>
// The ticket rides in the fragment, which a browser never sends to a server:
// it is in no access log (Nginx, Traefik, Cloudflare) and in no Referer. The
// page served here takes it out of the address bar first, posts it to
// /steam/motd/exchange, which spends it once and sets the normal Better Auth
// session cookie, and then replaces itself with the page the ticket was for.
//
// Every page it lands on, home included when a ticket fails, carries the
// MOTD flag (?ingame=1, motdDestination), so the site keeps its menu music
// off in the game window.
//
// `?ticket=` in the query is the old form, kept so game servers that still
// run an older plugin keep signing in until they update.

const TICKET_PATTERN = /^[A-Za-z0-9-]{32,128}$/;
const ticketSchema = z.string().regex(TICKET_PATTERN);

export const motdPageQuerySchema = z
	.object({ ticket: ticketSchema.optional() })
	.strict();
export const motdExchangeBodySchema = z
	.object({ ticket: ticketSchema })
	.strict();

/** A stored ticket, as the game server route wrote it. */
export type MotdTicketRecord = Readonly<Record<string, unknown>>;

/** Spends a ticket: its record if it was live, null if unknown, used or old. */
export type TakeMotdTicket = (
	ticket: string
) => Promise<MotdTicketRecord | null>;

export function hashMotdTicket(ticket: string): string {
	return createHash("sha256").update(ticket).digest("hex");
}

/** The ticket store of the API: one delete, so a ticket signs in once. */
export const takeStoredMotdTicket: TakeMotdTicket = async (ticket) =>
	await client.collection("renown_motd_tickets").findOneAndDelete({
		expiresAt: { $gt: new Date() },
		tokenHash: hashMotdTicket(ticket),
	});

function webURL(path: string): string {
	return new URL(path, env.RENOWN_WEB_URL).toString();
}

/** Nothing about a sign-in is cached, and no page it leads to learns of it. */
function keepPrivate(ctx: GenericEndpointContext): void {
	ctx.setHeader("Cache-Control", "no-store");
	ctx.setHeader("Referrer-Policy", "no-referrer");
}

/**
 * Signs the ticket's merc in and answers the page to go to: the ticket's own,
 * or for a banned account the account page, which says so. Null when the
 * ticket does not sign anyone in.
 */
async function spendTicket(
	ctx: GenericEndpointContext,
	take: TakeMotdTicket,
	ticket: string
): Promise<string | null> {
	const record = await take(ticket);
	if (!record || typeof record.steamId !== "string") {
		return null;
	}
	try {
		await signInSteamUser(ctx, record.steamId, "game");
	} catch (error) {
		if (steamFailureOutcome(error) !== "banned") {
			throw error;
		}
		return webURL(withMotdFlag("/account?steam=banned"));
	}
	return webURL(motdDestination(record));
}

const SCRIPT_ESCAPES: Record<string, string> = {
	"<": "\\u003C",
	">": "\\u003E",
	"\u2028": "\\u2028",
	"\u2029": "\\u2029",
};

/** A JS string literal that cannot close the script tag or break the line. */
function scriptString(value: string): string {
	return JSON.stringify(value).replace(
		/[<>\u2028\u2029]/g,
		(ch) => SCRIPT_ESCAPES[ch] ?? ch
	);
}

// The page's script. It reads nothing but the fragment and the API's answer.
function pageScript(home: string): string {
	return `(function(){var t=location.hash.slice(1),home=${scriptString(home)};history.replaceState(null,"",location.pathname);if(!/^[A-Za-z0-9-]{32,128}$/.test(t)){location.replace(home);return}fetch(location.pathname+"/exchange",{method:"POST",credentials:"same-origin",cache:"no-store",referrerPolicy:"no-referrer",headers:{"content-type":"application/json"},body:JSON.stringify({ticket:t})}).then(function(r){return r.ok?r.json():null}).then(function(b){location.replace(b&&typeof b.url==="string"?b.url:home)},function(){location.replace(home)})})();`;
}

const PAGE_STYLE =
	"html,body{margin:0;height:100%;background:#2b2523;color:#f2e6cf;font:700 20px/1.4 system-ui,sans-serif}body{display:grid;place-items:center}";

function sha256Source(source: string): string {
	return `'sha256-${createHash("sha256").update(source).digest("base64")}'`;
}

/** The page the MOTD window opens: no outside requests, no referrer. */
export function motdPage(home: string): Response {
	const script = pageScript(home);
	const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Renown</title><style>${PAGE_STYLE}</style></head><body><p>Signing in</p><script>${script}</script></body></html>`;
	return new Response(html, {
		headers: {
			"Cache-Control": "no-store",
			"Content-Security-Policy": `default-src 'none'; script-src ${sha256Source(script)}; style-src ${sha256Source(PAGE_STYLE)}; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
			"Content-Type": "text/html; charset=utf-8",
			"Referrer-Policy": "no-referrer",
			"X-Content-Type-Options": "nosniff",
		},
		status: 200,
	});
}

/** The two MOTD sign-in endpoints. `take` is the ticket store (tests pass their own). */
export function steamMotdEndpoints(
	take: TakeMotdTicket = takeStoredMotdTicket
) {
	return {
		steamMotd: createAuthEndpoint(
			"/steam/motd",
			{ method: "GET", query: motdPageQuerySchema },
			async (ctx) => {
				const ticket = ctx.query.ticket;
				if (ticket === undefined) {
					return motdPage(webURL(withMotdFlag("/")));
				}
				// The old form: spend it here and go on to the page, or home
				// signed out when it was used, too old or unknown.
				keepPrivate(ctx);
				throw ctx.redirect(
					(await spendTicket(ctx, take, ticket)) ?? webURL(withMotdFlag("/"))
				);
			}
		),
		steamMotdExchange: createAuthEndpoint(
			"/steam/motd/exchange",
			{ method: "POST", body: motdExchangeBodySchema },
			async (ctx) => {
				keepPrivate(ctx);
				const url = await spendTicket(ctx, take, ctx.body.ticket);
				if (url === null) {
					throw APIError.fromStatus("UNAUTHORIZED", {
						message: "MOTD sign-in ticket expired",
						status: 401,
					});
				}
				return ctx.json({ url });
			}
		),
	};
}
