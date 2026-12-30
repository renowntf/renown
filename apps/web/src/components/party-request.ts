// One request to the party desk of the API. Every answer is the whole party,
// so a success hands back the new party answer and a refusal its message.

import { env } from "@renown/env/web";
import type { PartyStatus } from "@renown/game-data";

import { isRecord } from "@/lib/api-read";
import { limited } from "@/lib/request-limit";
import { type SteamFeature, steamRequiredOf } from "@/lib/steam-required";

import { parsePartyStatus } from "./party-parse";
import { askSiteTime } from "./site-clock";

export type PartyAnswer =
	| { kind: "status"; status: PartyStatus }
	| {
			error: string;
			/** Set when the account has no Steam (lib/steam-required.ts). */
			feature?: SteamFeature;
			httpStatus: number;
			kind: "refused";
	  };

const FALLBACK_ERROR = "The party desk did not answer. Try again.";

/**
 * Asks the party desk: GET without a body, POST with one. Throws when there
 * is no answer within the time limit (lib/request-limit.ts).
 */
export async function askPartyDesk(
	path: string,
	body?: unknown,
	signal?: AbortSignal
): Promise<PartyAnswer> {
	const tellTime = askSiteTime();
	const response = await fetch(
		new URL(`/api/renown/party${path}`, env.NEXT_PUBLIC_SERVER_URL),
		{
			body: body === undefined ? undefined : JSON.stringify(body),
			cache: "no-store",
			credentials: "include",
			headers:
				body === undefined ? undefined : { "Content-Type": "application/json" },
			// A change still arrives when the player leaves the page right after.
			keepalive: body !== undefined,
			method: body === undefined ? "GET" : "POST",
			signal: limited(signal),
		}
	);
	const answer: unknown = await response.json().catch(() => null);
	if (response.ok) {
		const status = parsePartyStatus(answer);
		if (status) {
			tellTime(status.generatedAt);
			return { kind: "status", status };
		}
		return { error: FALLBACK_ERROR, httpStatus: 502, kind: "refused" };
	}
	const feature = steamRequiredOf(response.status, answer);
	return {
		...(feature ? { feature } : {}),
		error:
			// The API's own refusals are JSON with a message, a 404 too ("No
			// party has this code"); a route the API does not have answers
			// plain text, and gets the fallback.
			isRecord(answer) &&
			typeof answer.error === "string" &&
			answer.error.trim()
				? answer.error
				: FALLBACK_ERROR,
		httpStatus: response.status,
		kind: "refused",
	};
}

/**
 * Whether the party desk may have done what was asked without saying so: no
 * answer in time (status 0), or an error on the way. The page then asks for
 * the party again. It never sends the change a second time (#789).
 */
export function mayHaveWorked(httpStatus: number): boolean {
	return httpStatus === 0 || httpStatus >= 500;
}

/** The message for a request that never got an answer. */
export function partyRefusal(error: unknown): string {
	return error instanceof TypeError
		? "Could not reach the party desk. Check your connection."
		: FALLBACK_ERROR;
}
