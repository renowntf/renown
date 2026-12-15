// The admin portal's calls to the API. Every one sends the session cookie;
// the API reads the role from it on every request (apps/server
// admin-access.ts), so nothing here decides who may do what.

import { env } from "@renown/env/web";
import { parseStaffMe, type StaffMe } from "@renown/game-data";

export type AdminFetch = (input: URL, init: RequestInit) => Promise<Response>;

const browserFetch: AdminFetch = (input, init) => fetch(input, init);

/** The address of an API path. */
export function adminUrl(path: string): URL {
	return new URL(path, env.NEXT_PUBLIC_SERVER_URL);
}

/**
 * The staff session: the role and the areas it opens, or null for anyone
 * the API does not answer with 200 and a staff answer.
 */
export async function readStaffMe(
	fetchMe: AdminFetch = browserFetch,
	signal?: AbortSignal
): Promise<StaffMe | null> {
	try {
		const response = await fetchMe(adminUrl("/api/renown/admin/me"), {
			cache: "no-store",
			credentials: "include",
			signal,
		});
		if (response.status !== 200) {
			return null;
		}
		return parseStaffMe(await response.json());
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

/** A staff write with a JSON body: the API's error message, or null. */
export async function adminWrite(
	path: string,
	body: unknown
): Promise<string | null> {
	try {
		const response = await fetch(adminUrl(path), {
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
