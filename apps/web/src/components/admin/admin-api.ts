// The admin portal's calls to the API. Every one sends the session cookie;
// the API reads the role from it on every request (apps/server
// admin-access.ts), so nothing here decides who may do what.

import { env } from "@renown/env/web";
import {
	type ChatMute,
	parseSecondStepAsk,
	parseStaffMe,
	SECOND_STEP_CODES,
	type StaffMe,
} from "@renown/game-data";

import { noteRefusedRead, steppedFetch } from "@/lib/second-step";
import { zoneWords } from "@/lib/time-zone/format";

export type AdminFetch = (input: URL, init: RequestInit) => Promise<Response>;

const browserFetch: AdminFetch = (input, init) => fetch(input, init);

/** The address of an API path. */
export function adminUrl(path: string): URL {
	return new URL(path, env.NEXT_PUBLIC_SERVER_URL);
}

/** Who is at the door: staff, staff whose second step is missing (not
 * passed on this session yet, or not set up), or not known, because the API
 * did not answer. */
export type StaffDoorAnswer =
	| { me: StaffMe }
	| { step: "needed" | "setup" }
	| { unknown: true };

/** Too many requests, or a server error: no word about who is asking. */
function saysNothing(status: number): boolean {
	return status === 429 || status >= 500;
}

/**
 * The staff session: the role and the areas it opens, or null for anyone
 * the API answers without a staff answer. No answer at all is not a refusal.
 */
export async function readStaffMe(
	fetchMe: AdminFetch = browserFetch,
	signal?: AbortSignal
): Promise<StaffDoorAnswer | null> {
	let response: Response;
	try {
		response = await fetchMe(adminUrl("/api/renown/admin/me"), {
			cache: "no-store",
			credentials: "include",
			signal,
		});
	} catch {
		return { unknown: true };
	}
	if (saysNothing(response.status)) {
		return { unknown: true };
	}
	try {
		const body: unknown = await response.json();
		if (response.status === 200) {
			const me = parseStaffMe(body);
			return me && { me };
		}
		const ask = parseSecondStepAsk(response.status, body);
		return (
			ask && {
				step: ask.code === SECOND_STEP_CODES.setup ? "setup" : "needed",
			}
		);
	} catch {
		return null;
	}
}

/** A staff read: the parsed answer, or the API's error message and whether it
 * refused this account. */
export async function adminRead<T>(
	path: string,
	parse: (value: unknown) => T | null,
	signal?: AbortSignal
): Promise<{ data: T } | { error: string; refused?: boolean }> {
	try {
		const response = await fetch(adminUrl(path), {
			cache: "no-store",
			credentials: "include",
			signal,
		});
		const body = await response.json().catch(() => null);
		const data = response.ok ? parse(body) : null;
		if (data) {
			return { data };
		}
		noteRefusedRead(response.status, body);
		const error = (body as { error?: unknown } | null)?.error;
		return {
			error:
				typeof error === "string"
					? error
					: `The API answered ${response.status}`,
			refused: response.status === 403,
		};
	} catch {
		return { error: "Could not reach the API" };
	}
}

/** A staff request with a JSON body that answers something: the parsed
 * answer, or the API's error message. Asks to confirm it's you when the API
 * wants that first. */
export async function adminAsk<T>(
	path: string,
	body: unknown,
	parse: (value: unknown) => T | null
): Promise<{ data: T } | { error: string }> {
	try {
		const response = await steppedFetch(adminUrl(path), {
			body: JSON.stringify(body),
			credentials: "include",
			headers: { "Content-Type": "application/json" },
			method: "POST",
		});
		const answer: unknown = await response.json().catch(() => null);
		const data = response.ok ? parse(answer) : null;
		if (data !== null) {
			return { data };
		}
		const error = (answer as { error?: unknown } | null)?.error;
		return {
			error:
				typeof error === "string"
					? error
					: `The API answered ${response.status}`,
		};
	} catch {
		return { error: "Could not reach the API" };
	}
}

/** A staff write: the API's error message, or null when it worked. */
export async function adminWrite(
	path: string,
	body: unknown
): Promise<string | null> {
	const answer = await adminAsk(path, body, () => true);
	return "error" in answer ? answer.error : null;
}

const WHEN: Intl.DateTimeFormatOptions = {
	dateStyle: "medium",
	timeStyle: "short",
};

/** An ISO time as staff read it: "14 Dec 2026, 18:05". */
export function formatWhen(iso: string, zone: string): string {
	return zoneWords(iso, WHEN, zone, "en-GB") || iso;
}

const SHORT: Intl.DateTimeFormatOptions = {
	day: "numeric",
	hour: "2-digit",
	minute: "2-digit",
	month: "short",
};

/** An ISO time in a row: "15 Dec, 20:00"; nothing for one that is not. */
export function shortWhen(iso: string, zone: string): string {
	return zoneWords(iso, SHORT, zone, "en-GB");
}

/** How a mute stands: "Muted until 15 Dec, 20:00", or a ban without end. */
export function mutedWords(until: string | null, zone: string): string {
	return until === null
		? "Banned from chat"
		: `Muted until ${shortWhen(until, zone)}`;
}

/** A mute or ban in full: how it stands, who gave it and why. */
export function standingWords(
	{ by, reason, until }: Pick<ChatMute, "by" | "reason" | "until">,
	zone: string
): string {
	return `${mutedWords(until, zone)}, by ${by}. Reason: ${reason}`;
}
