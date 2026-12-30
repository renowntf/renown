// The apply page's calls to the API (apps/server routes/applications.ts).
// The API reads who asks from the session cookie and checks every need itself.

import { env } from "@renown/env/web";
import {
	type ApplicationInput,
	type ApplicationsAnswer,
	parseApplicationsAnswer,
} from "@renown/game-data";

import { steamRequiredOf } from "@/lib/steam-required";

export type ApplyAnswer =
	| { answer: ApplicationsAnswer; kind: "ready" }
	| { error: string; kind: "failed" }
	| { kind: "steam" };

async function ask(init: RequestInit): Promise<ApplyAnswer> {
	try {
		const response = await fetch(
			new URL("/api/renown/applications", env.NEXT_PUBLIC_SERVER_URL),
			{ cache: "no-store", credentials: "include", ...init }
		);
		const body: unknown = await response.json().catch(() => null);
		const answer = response.ok ? parseApplicationsAnswer(body) : null;
		if (answer) {
			return { answer, kind: "ready" };
		}
		if (steamRequiredOf(response.status, body)) {
			return { kind: "steam" };
		}
		const error = (body as { error?: unknown } | null)?.error;
		return {
			error:
				typeof error === "string"
					? error
					: "This did not work. Try again in a minute.",
			kind: "failed",
		};
	} catch {
		return { error: "Could not reach Renown. Try again.", kind: "failed" };
	}
}

export function readApplications(signal: AbortSignal): Promise<ApplyAnswer> {
	return ask({ signal });
}

export function sendApplication(input: ApplicationInput): Promise<ApplyAnswer> {
	return ask({
		body: JSON.stringify(input),
		headers: { "Content-Type": "application/json" },
		method: "POST",
	});
}
