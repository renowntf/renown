// Whether the merc is told 10 minutes before each surge event
// (apps/server/src/routes/surges.ts). Each request ends at the time limit.

import { env } from "@renown/env/web";

import { limited } from "@/lib/request-limit";

function call(init: RequestInit): Promise<Response> {
	return fetch(
		new URL("/api/renown/surges/remind", env.NEXT_PUBLIC_SERVER_URL),
		{ cache: "no-store", credentials: "include", ...init }
	);
}

/**
 * The saved side of the switch. "none" for someone who cannot have one: the
 * session is over (401), or the account has no Steam (409). Null when it
 * cannot be read.
 */
export async function readRemind(
	signal?: AbortSignal
): Promise<boolean | "none" | null> {
	try {
		const response = await call({ signal: limited(signal) });
		if (response.status === 401 || response.status === 409) {
			return "none";
		}
		const answer = (response.ok ? await response.json() : null) as {
			on?: unknown;
		} | null;
		return typeof answer?.on === "boolean" ? answer.on : null;
	} catch {
		return null;
	}
}

/** True once the API has saved it. */
export async function saveRemind(on: boolean): Promise<boolean> {
	try {
		const response = await call({
			body: JSON.stringify({ on }),
			headers: { "Content-Type": "application/json" },
			method: "POST",
			signal: limited(),
		});
		return response.ok;
	} catch {
		return false;
	}
}
