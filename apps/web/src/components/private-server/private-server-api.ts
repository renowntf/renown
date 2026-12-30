// The site's calls for private servers (apps/server/src/routes/
// private-server.ts). Every answer is the whole of what /private shows.

import { env } from "@renown/env/web";
import { type PrivateServerAnswer, parsePrivateServer } from "@renown/game-data";

import { isRecord } from "@/lib/api-read";
import { type SteamFeature, steamRequiredOf } from "@/lib/steam-required";

export type PrivateServerResult =
	| { data: PrivateServerAnswer; ok: true }
	| {
			error: string;
			/** Set when the account has no Steam (lib/steam-required.ts). */
			feature: SteamFeature | null;
			ok: false;
	  };

export type PrivateServerChange =
	| { path: "/close" }
	| { path: "/list"; body: { add?: string[]; remove?: string[] } }
	| { path: "/open" };

const NO_ANSWER = "Private servers did not answer. Try again.";

/** Reads what /private shows, or makes a change and reads it after. */
export async function askPrivateServer(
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
				signal,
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
			ok: false,
		};
	} catch {
		return {
			error: "Could not reach Renown. Check your connection.",
			feature: null,
			ok: false,
		};
	}
}
