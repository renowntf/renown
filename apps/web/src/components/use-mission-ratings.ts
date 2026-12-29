"use client";

// What mercs think of a mission or a map. After every run the game asks
// "How was the mission?" (Bad, Good or Very good) and the API sums the answers:
//   GET /api/renown/ratings/missions   per mission (its popfile)
//   GET /api/renown/ratings/maps       per map
// Only missions and maps with at least 5 ratings are listed. The answer is
// read by a parser, so a malformed answer never reaches the screen, and one
// fetch per kind is shared by every rating on the page.

import { env } from "@renown/env/web";
import { useEffect, useState } from "react";

export type RatingKind = "maps" | "missions";

export interface RatingDistribution {
	bad: number;
	good: number;
	very_good: number;
}

export interface CrowdRating {
	/** Bad 0, Good 1, Very good 2, averaged. */
	average: number;
	count: number;
	distribution: RatingDistribution;
	id: string;
	/** 1 to 5: Bad 1, Good 3, Very good 5. */
	stars: number;
}

export type CrowdRatings = ReadonlyMap<string, CrowdRating>;

/** How the game writes a mission or map name in a rating: lower case, and
 *  anything but letters, digits, _ and - replaced (see the plugin's
 *  ratings.inc). */
export function ratingKey(name: string, kind: RatingKind = "missions"): string {
	return name
		.toLowerCase()
		.replace(
			kind === "maps" ? /[^a-z0-9_]/g : /[^a-z0-9_-]/g,
			kind === "maps" ? "_" : "-"
		);
}

function tally(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0
		? Math.floor(value)
		: 0;
}

/** Reads `{ items: [...] }`; null when the answer is not a rating list. */
export function parseCrowdRatings(value: unknown): CrowdRatings | null {
	if (!(value && typeof value === "object" && "items" in value)) {
		return null;
	}
	const { items } = value as { items: unknown };
	if (!Array.isArray(items)) {
		return null;
	}
	const ratings = new Map<string, CrowdRating>();
	for (const raw of items) {
		if (!(raw && typeof raw === "object")) {
			continue;
		}
		const item = raw as Record<string, unknown>;
		const spread = (item.distribution ?? {}) as Record<string, unknown>;
		const distribution = {
			bad: tally(spread.bad),
			good: tally(spread.good),
			very_good: tally(spread.very_good),
		};
		const count = distribution.bad + distribution.good + distribution.very_good;
		if (typeof item.id !== "string" || count === 0) {
			continue;
		}
		// Worked out again from the spread, so the stars always match it.
		const average = (distribution.good + distribution.very_good * 2) / count;
		ratings.set(item.id, {
			average: Math.round(average * 100) / 100,
			count,
			distribution,
			id: item.id,
			stars: Math.round((1 + average * 2) * 10) / 10,
		});
	}
	return ratings;
}

const REFRESH_MS = 60_000;
const shared = new Map<
	RatingKind,
	{ at: number; promise: Promise<CrowdRatings | null> }
>();

function loadRatings(kind: RatingKind): Promise<CrowdRatings | null> {
	const now = Date.now();
	const cached = shared.get(kind);
	if (cached && now - cached.at < REFRESH_MS) {
		return cached.promise;
	}
	const promise = fetch(
		new URL(`/api/renown/ratings/${kind}`, env.NEXT_PUBLIC_SERVER_URL)
	)
		.then((response) => (response.ok ? response.json() : null))
		.then(parseCrowdRatings)
		.catch(() => null);
	shared.set(kind, { at: now, promise });
	return promise;
}

/** Every listed mission or map rating, or null until (or unless) the API
 *  answers. */
export function useCrowdRatings(kind: RatingKind): CrowdRatings | null {
	const [ratings, setRatings] = useState<CrowdRatings | null>(null);
	useEffect(() => {
		let live = true;
		loadRatings(kind).then((answer) => {
			if (live) {
				setRatings(answer);
			}
		});
		return () => {
			live = false;
		};
	}, [kind]);
	return ratings;
}
