// The API's standing for achievements: `GET /api/renown/achievements`
// (Engineering's achievement store), each achievement's tier and value.

import { env } from "@renown/env/web";
import { useEffect, useState } from "react";

import { isRecord } from "../../lib/api-read";
import type { ServedStanding } from "./achievements-count";

/** The answer's achievements by id, tier kept within -1..3. Null when the
 * answer has no list (an older API). */
function parseServed(answer: unknown): Map<string, ServedStanding> | null {
	const list = isRecord(answer) ? answer.achievements : undefined;
	if (!Array.isArray(list)) {
		return null;
	}
	const map = new Map<string, ServedStanding>();
	for (const entry of list) {
		if (
			isRecord(entry) &&
			typeof entry.id === "string" &&
			Number.isInteger(entry.tier) &&
			typeof entry.value === "number"
		) {
			map.set(entry.id, {
				tier: Math.max(-1, Math.min(3, entry.tier as number)),
				value: Math.max(0, entry.value),
			});
		}
	}
	return map;
}

/** Null until the API answers, or on an older API. */
export function useServedAchievements(
	authenticated: boolean
): ReadonlyMap<string, ServedStanding> | null {
	const [served, setServed] = useState<ReadonlyMap<
		string,
		ServedStanding
	> | null>(null);
	useEffect(() => {
		if (!authenticated) {
			setServed(null);
			return;
		}
		const controller = new AbortController();
		fetch(new URL("/api/renown/achievements", env.NEXT_PUBLIC_SERVER_URL), {
			cache: "no-store",
			credentials: "include",
			signal: controller.signal,
		})
			.then((response) => (response.ok ? response.json() : null))
			.then((answer: unknown) => {
				const map = parseServed(answer);
				if (map) {
					setServed(map);
				}
			})
			.catch(() => {
				// No answer: the site's own counting stands.
			});
		return () => controller.abort();
	}, [authenticated]);
	return served;
}
