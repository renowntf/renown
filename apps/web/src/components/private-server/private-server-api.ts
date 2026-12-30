// The site's calls for private servers (apps/server/src/routes/
// private-server.ts). Every answer is the whole of what /private shows.

import { env } from "@renown/env/web";
import {
	type PrivateServerAnswer,
	parsePrivateServer,
} from "@renown/game-data";

import { isRecord } from "@/lib/api-read";
import { limited } from "@/lib/request-limit";
import { type SteamFeature, steamRequiredOf } from "@/lib/steam-required";

import { changeMade } from "./private-server-words";

export type PrivateServerResult =
	| { data: PrivateServerAnswer; ok: true }
	| {
			error: string;
			/** Set when the account has no Steam (lib/steam-required.ts). */
			feature: SteamFeature | null;
			/** No answer, or one that cannot be read: a change may be made. */
			lost: boolean;
			ok: false;
	  };

export type PrivateServerChange =
	| { path: "/close" }
	| { path: "/list"; body: { add?: string[]; remove?: string[] } }
	| { path: "/open" };

const NO_ANSWER = "Private servers did not answer. Try again.";

/**
 * Reads what /private shows, or makes a change and reads it after. A change
 * whose answer was lost may be made all the same: it is never sent again,
 * what /private shows now says whether it went through (#946).
 */
export async function askPrivateServer(
	change?: PrivateServerChange,
	signal?: AbortSignal
): Promise<PrivateServerResult> {
	const result = await askOnce(change, signal);
	if (!change || result.ok || !result.lost) {
		return result;
	}
	const now = await askOnce(undefined, signal);
	return now.ok && changeMade(change, now.data) ? now : result;
}

async function askOnce(
	change?: PrivateServerChange,
	signal?: AbortSignal
): Promise<PrivateServerResult> {
	try {
		const response = await fetch(
			new URL(
				`/api/renown/private-server${change?.path ?? ""}`,
				env.NEXT_PUBLIC_SERVER_URL
			),
			{
				cache: "no-store",
				credentials: "include",
				signal: limited(signal),
				...(change
					? {
							body: JSON.stringify("body" in change ? change.body : {}),
							headers: { "Content-Type": "application/json" },
							method: "POST",
						}
					: {}),
			}
		);
		const body: unknown = await response.json().catch(() => null);
		const data = response.ok ? parsePrivateServer(body) : null;
		if (data) {
			return { data, ok: true };
		}
		return {
			error:
				!response.ok && isRecord(body) && typeof body.error === "string"
					? body.error
					: NO_ANSWER,
			feature: steamRequiredOf(response.status, body),
			lost: response.ok,
			ok: false,
		};
	} catch {
		return {
			error: "Could not reach Renown. Check your connection.",
			feature: null,
			lost: true,
			ok: false,
		};
	}
}
