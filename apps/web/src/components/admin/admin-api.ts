// The admin portal's calls to the API. Every one sends the session cookie;
// the API reads the role from it on every request (apps/server
// admin-access.ts), so nothing here decides who may do what.

import { env } from "@renown/env/web";
import {
	parseSecondStepAsk,
	parseStaffMe,
	SECOND_STEP_CODES,
	type StaffMe,
} from "@renown/game-data";

import { noteRefusedRead, steppedFetch } from "@/lib/second-step";

export type AdminFetch = (input: URL, init: RequestInit) => Promise<Response>;

const browserFetch: AdminFetch = (input, init) => fetch(input, init);

/** The address of an API path. */
export function adminUrl(path: string): URL {
	return new URL(path, env.NEXT_PUBLIC_SERVER_URL);
}

/** Who is at the door: staff, staff whose second step is missing (not
 * passed on this session yet, or not set up), or nobody it opens for. */
export type StaffDoorAnswer = { me: StaffMe } | { step: "needed" | "setup" };

/**
 * The staff session: the role and the areas it opens, or null for anyone
 * the API does not answer with 200 and a staff answer.
 */
export async function readStaffMe(
	fetchMe: AdminFetch = browserFetch,
	signal?: AbortSignal
): Promise<StaffDoorAnswer | null> {
	try {
		const response = await fetchMe(adminUrl("/api/renown/admin/me"), {
			cache: "no-store",
			credentials: "include",
			signal,
		});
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

/** A staff read: the parsed answer, or the API's error message. */
export async function adminRead<T>(
	path: string,
	parse: (value: unknown) => T | null,
	signal?: AbortSignal
): Promise<{ data: T } | { error: string }> {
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
		};
	} catch {
		return { error: "Could not reach the API" };
	}
}

/** A staff write with a JSON body: the API's error message, or null. Asks
 * to confirm it's you when the API wants that first. */
export async function adminWrite(
	path: string,
	body: unknown
): Promise<string | null> {
	try {
		const response = await steppedFetch(adminUrl(path), {
			body: JSON.stringify(body),
			credentials: "include",
			headers: { "Content-Type": "application/json" },
			method: "POST",
		});
		if (response.ok) {
			return null;
		}
		const answer = (await response.json().catch(() => null)) as {
			error?: unknown;
		} | null;
		return typeof answer?.error === "string"
			? answer.error
			: `The API answered ${response.status}`;
	} catch {
		return "Could not reach the API";
	}
}

const WHEN = new Intl.DateTimeFormat("en-GB", {
	dateStyle: "medium",
	timeStyle: "short",
});

/** An ISO time as staff read it: "14 Dec 2026, 18:05". */
export function formatWhen(iso: string): string {
	const time = Date.parse(iso);
	return Number.isFinite(time) ? WHEN.format(time) : iso;
}

const SHORT = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	hour: "2-digit",
	minute: "2-digit",
	month: "short",
});

/** An ISO time in a row: "15 Dec, 20:00"; nothing for one that is not. */
export function shortWhen(iso: string): string {
	const time = Date.parse(iso);
	return Number.isFinite(time) ? SHORT.format(time) : "";
}

const DAY = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	year: "numeric",
});

/** The day of an ISO time: "3 Dec 2026"; nothing for one that is not. */
export function dayOf(iso: string): string {
	const time = Date.parse(iso);
	return Number.isFinite(time) ? DAY.format(time) : "";
}

/** How a mute stands: "Muted until 15 Dec, 20:00", or a ban without end. */
export function mutedWords(until: string | null): string {
	return until === null
		? "Banned from chat"
		: `Muted until ${shortWhen(until)}`;
}
