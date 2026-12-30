// The creator pages' calls to the API (apps/server routes/creators.ts). The
// API reads who asks from the session cookie, and asks Steam whose item a
// submission is.

import { env } from "@renown/env/web";
import {
	type CreatorView,
	parseCreatorAnswer,
	parseSubmissionsAnswer,
	type SubmissionsAnswer,
} from "@renown/game-data";
import { useEffect, useState } from "react";

import { steamRequiredOf } from "@/lib/steam-required";

export type SubmitAnswer =
	| { answer: SubmissionsAnswer; kind: "ready" }
	| { error: string; kind: "failed" }
	| { kind: "steam" };

async function ask(init: RequestInit): Promise<SubmitAnswer> {
	try {
		const response = await fetch(
			new URL("/api/renown/creators/submissions", env.NEXT_PUBLIC_SERVER_URL),
			{ cache: "no-store", credentials: "include", ...init }
		);
		const body: unknown = await response.json().catch(() => null);
		const answer = response.ok ? parseSubmissionsAnswer(body) : null;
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

export function readSubmissions(signal: AbortSignal): Promise<SubmitAnswer> {
	return ask({ signal });
}

export function sendSubmission(input: {
	link: string;
	missions: string;
}): Promise<SubmitAnswer> {
	return ask({
		body: JSON.stringify(input),
		headers: { "Content-Type": "application/json" },
		method: "POST",
	});
}

/** What a merc made that Renown uses, for their profile: null while unknown,
 *  when there is nothing or when the read failed, and whether it finished. */
export function usePlayerCreator(steamId: string): {
	creator: CreatorView | null;
	done: boolean;
} {
	const [load, setLoad] = useState<{
		creator: CreatorView | null;
		steamId: string;
	} | null>(null);
	useEffect(() => {
		const controller = new AbortController();
		fetch(
			new URL(
				`/api/renown/creators/${encodeURIComponent(steamId)}`,
				env.NEXT_PUBLIC_SERVER_URL
			),
			{ signal: controller.signal }
		)
			.then((response) => (response.ok ? response.json() : null))
			.then((answer: unknown) =>
				setLoad({
					creator: parseCreatorAnswer(answer)?.creator ?? null,
					steamId,
				})
			)
			.catch(() => {
				if (!controller.signal.aborted) {
					setLoad({ creator: null, steamId });
				}
			});
		return () => controller.abort();
	}, [steamId]);
	const done = load?.steamId === steamId;
	return { creator: done ? (load?.creator ?? null) : null, done };
}
