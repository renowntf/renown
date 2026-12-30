// What the bell asks the API. Each request ends at the time limit, so one
// that hangs never keeps the bell from asking again.

import { env } from "@renown/env/web";

import { limited } from "@/lib/request-limit";
import type { MissedMarks } from "./notification-copies";

function address(path = ""): URL {
	return new URL(
		`/api/renown/notifications${path}`,
		env.NEXT_PUBLIC_SERVER_URL
	);
}

/** `signal` ends when the bell goes away. */
export async function askNotifications(signal: AbortSignal): Promise<Response> {
	return await fetch(address(), {
		cache: "no-store",
		credentials: "include",
		signal: limited(signal),
	});
}

/** A mark that does not arrive here goes out again after the next good read
 * (`missedMarks` in notification-copies.ts). */
export async function sendMarks(
	path: "/dismiss" | "/read",
	body: { all: true } | { ids: readonly string[] }
): Promise<void> {
	await fetch(address(path), {
		body: JSON.stringify(body),
		credentials: "include",
		headers: { "Content-Type": "application/json" },
		method: "POST",
		signal: limited(),
	}).catch(() => undefined);
}

export function sendMissedMarks({ allRead, dismissed, read }: MissedMarks) {
	if (dismissed.length > 0) {
		void sendMarks("/dismiss", { ids: dismissed });
	}
	if (allRead) {
		void sendMarks("/read", { all: true });
	} else if (read.length > 0) {
		void sendMarks("/read", { ids: read });
	}
}
