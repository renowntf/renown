// Steam OpenID: the sign-in request and callback fields, and the check of
// Steam's answer with Steam itself.

import { APIError } from "better-auth/api";
import { z } from "zod";

export const STEAM_OPENID_URL = "https://steamcommunity.com/openid/login";
/** How long Steam gets to answer the sign-in check, like the other Steam
 *  reads (steam-profile.ts and the rest). */
export const STEAM_VERIFY_TIMEOUT_MS = 8000;
export const STEAM_STATE_COOKIE = "renown-steam-state";
export const steamQuerySchema = z
	.object({
		"openid.assoc_handle": z.string().max(128),
		"openid.claimed_id": z.string().url().max(256),
		"openid.identity": z.string().url().max(256),
		"openid.mode": z.string().max(32),
		"openid.ns": z.string().url().max(256),
		"openid.op_endpoint": z.string().url().max(256),
		"openid.response_nonce": z.string().max(128),
		"openid.return_to": z.string().url().max(512),
		"openid.sig": z.string().max(256),
		"openid.signed": z.string().max(512),
		state: z.string().min(16).max(128),
	})
	.catchall(z.string().max(512));

const OPENID_FIELDS = [
	"openid.ns",
	"openid.mode",
	"openid.op_endpoint",
	"openid.return_to",
	"openid.response_nonce",
	"openid.assoc_handle",
	"openid.signed",
	"openid.sig",
	"openid.identity",
	"openid.claimed_id",
] as const;

/** The query flag that marks a page as opened in TF2's MOTD window. The web
 *  app reads it once and keeps the menu music off for the rest of that
 *  window's visit (apps/web src/lib/in-game.ts, IN_GAME_PARAM). */
export const MOTD_FLAG = "ingame=1";

/** A site path with the MOTD flag, before any fragment. */
export function withMotdFlag(path: string): string {
	const hashAt = path.indexOf("#");
	const base = hashAt === -1 ? path : path.slice(0, hashAt);
	const hash = hashAt === -1 ? "" : path.slice(hashAt);
	return `${base}${base.includes("?") ? "&" : "?"}${MOTD_FLAG}${hash}`;
}

function motdPath(ticket: Readonly<Record<string, unknown>>): string {
	if (
		ticket.purpose === "match" &&
		typeof ticket.runId === "string" &&
		/^[a-z0-9_-]{1,64}$/.test(ticket.runId)
	) {
		return `/match?runId=${encodeURIComponent(ticket.runId)}`;
	}
	if (ticket.purpose === "pick") {
		return "/pick";
	}
	if (ticket.purpose === "mastery") {
		return "/contracts#mastery";
	}
	if (ticket.purpose === "records") {
		return "/records";
	}
	if (ticket.purpose === "store") {
		return "/mann-co";
	}
	if (ticket.purpose === "pass") {
		return "/pass";
	}
	return "/?steam=connected";
}

/**
 * Where a MOTD sign-in lands, by the ticket's purpose: "match" goes to the
 * run's match page, "pick" to the perk pick page (/pick, which reads the
 * merc's open pick itself), "mastery" to the class mastery board and its
 * final rewards, "records" to the records pages, "store" to the Mann Co.
 * Store, "pass" to the season pass, anything else home. Every one carries
 * the MOTD flag.
 */
export function motdDestination(
	ticket: Readonly<Record<string, unknown>>
): string {
	return withMotdFlag(motdPath(ticket));
}

/** The callback's state is missing, used, or out of time. */
export const STEAM_STATE_EXPIRED = "Steam sign-in state expired";
/** What Better Auth's admin plugin answers when a banned account signs in. */
const BANNED_USER = "BANNED_USER";

/** What the account page says when a Steam round trip fails. */
export type SteamFailure = "banned" | "expired" | "failed" | "unreachable";

/** The failure the account page has words for: one a merc can retry, or a
 *  banned account. Null for anything else (a redirect, or a fault that must
 *  stay a fault). */
export function steamFailureOutcome(error: unknown): SteamFailure | null {
	if (!(error instanceof APIError)) {
		return null;
	}
	if (error.status === "SERVICE_UNAVAILABLE") {
		return "unreachable";
	}
	if (error.status === "FORBIDDEN" && error.body?.code === BANNED_USER) {
		return "banned";
	}
	if (error.status !== "UNAUTHORIZED") {
		return null;
	}
	return error.message === STEAM_STATE_EXPIRED ? "expired" : "failed";
}

export function invalidSteamResponse(message: string): never {
	throw APIError.fromStatus("UNAUTHORIZED", { message, status: 401 });
}

/** Steam did not answer the check in time, or the request failed on the way:
 *  a 503 the merc can act on, not a hang. */
export function steamUnreachable(): never {
	throw APIError.fromStatus("SERVICE_UNAVAILABLE", {
		message:
			"Steam did not answer the sign-in check. Go back to Renown and sign in with Steam again.",
	});
}

export async function verifySteamResponse(
	query: z.infer<typeof steamQuerySchema>,
	timeoutMs = STEAM_VERIFY_TIMEOUT_MS
): Promise<string> {
	const claimedMatch =
		/^https:\/\/steamcommunity\.com\/openid\/id\/(\d+)$/.exec(
			query["openid.claimed_id"]
		);
	const steamId = claimedMatch?.[1];
	if (!steamId) {
		invalidSteamResponse("Steam identity is invalid");
	}

	const verificationParams = new URLSearchParams();
	for (const field of OPENID_FIELDS) {
		if (field === "openid.mode") {
			verificationParams.set(field, "check_authentication");
			continue;
		}
		const value = query[field];
		if (value) {
			verificationParams.set(field, value);
		}
	}

	const signal = AbortSignal.timeout(timeoutMs);
	let verificationBody: string;
	try {
		const response = await fetch(STEAM_OPENID_URL, {
			body: verificationParams,
			headers: { "content-type": "application/x-www-form-urlencoded" },
			method: "POST",
			signal,
		});
		if (!response.ok) {
			invalidSteamResponse("Steam verification is unavailable");
		}
		verificationBody = await response.text();
	} catch (error) {
		if (error instanceof APIError) {
			throw error;
		}
		steamUnreachable();
	}
	if (!/^is_valid:true$/m.test(verificationBody)) {
		invalidSteamResponse("Steam verification failed");
	}
	return steamId;
}
