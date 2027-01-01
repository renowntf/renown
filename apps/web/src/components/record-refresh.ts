"use client";

// Keeps the merc's record as the API has it while the page stays open. A merc
// plays with the site in the background: their season contracts, class ranks,
// levels, medals and stats change in the game. So the portal answer
// (use-portal-data.ts) is asked for again when they come back to the tab,
// when a match of theirs ended or they left a server, and when the season
// turns over.

import { env } from "@renown/env/web";
import {
	type PortalSnapshot,
	type PublicPortalSnapshot,
	withReportedProgress,
} from "@renown/game-data";
import { useEffect, useRef } from "react";

import { askOnTabReturn } from "@/lib/tab-return";

import type { fetchLeaderboards } from "./portal/leaderboard-entries";
import { onPostMatchChange, onPresenceChange } from "./presence-push";
import { atSiteTime, siteNow } from "./site-clock";

/** Coming back to the tab asks at most this often. */
const RETURN_EVERY_MS = 60_000;
/** The game server's last report comes in a moment after the news. */
const NEWS_SETTLES_MS = 5000;
/** A moment after midnight, so the API has turned over too. */
const TURN_OVER_MS = 3000;
const DAY_MS = 86_400_000;

type Profile = PortalSnapshot["profile"];

export interface FreshRecord {
	/** Null for a guest. */
	profile: Profile | null;
	snapshot: PortalSnapshot;
}

/** True for an answer with a whole portal in it. */
export function isWholePortal(answer: Partial<PublicPortalSnapshot>): boolean {
	return Boolean(
		answer.featuredModes && answer.today && answer.week && answer.progression
	);
}

/**
 * The record as the API has it now, or null when it did not come whole. A
 * session that ended answers no profile, and its portal is a guest's: that is
 * no record of this merc.
 */
export async function readRecord(
	signedIn: boolean,
	signal?: AbortSignal
): Promise<FreshRecord | null> {
	const ask = (path: string) =>
		fetch(new URL(path, env.NEXT_PUBLIC_SERVER_URL), {
			cache: "no-store",
			credentials: "include",
			signal,
		});
	try {
		const [portal, profile] = await Promise.all([
			ask("/api/renown/portal"),
			signedIn ? ask("/api/renown/profile") : null,
		]);
		if (!(portal.ok && (profile === null || profile.ok))) {
			return null;
		}
		const answer = (await portal.json()) as PublicPortalSnapshot;
		return isWholePortal(answer)
			? {
					profile: profile ? ((await profile.json()) as Profile) : null,
					snapshot: withReportedProgress(answer),
				}
			: null;
	} catch {
		return null;
	}
}

/** The page's snapshot with the fresh record. The server list and the
 * leaderboards have requests of their own and stay. */
export function withFreshRecord(
	current: PortalSnapshot,
	{ profile, snapshot }: FreshRecord
): PortalSnapshot {
	return {
		...snapshot,
		activity: current.activity,
		leaderboards: current.leaderboards,
		profile: profile ?? current.profile,
	};
}

/** The page's snapshot with the leaderboards and the merc's own profile, in
 * one change. Null for a profile that did not come: the one it has stays. */
export function withBoardsAndProfile(
	current: PortalSnapshot,
	boards: Awaited<ReturnType<typeof fetchLeaderboards>>,
	profile: Profile | null
): PortalSnapshot {
	const leaderboards = { ...current.leaderboards };
	for (const { entries, scope } of boards) {
		leaderboards[scope] = entries;
	}
	return { ...current, leaderboards, profile: profile ?? current.profile };
}

/** Their run ended, or they joined or left a server. */
const MATCH_NEWS = [onPostMatchChange, onPresenceChange];

/** Calls `ask` a moment after news of the merc's match, once for news that
 * comes together. Returns the way to stop. */
export function askAfterMatchNews(
	ask: () => void,
	settleMs = NEWS_SETTLES_MS,
	news: readonly ((listener: () => void) => () => void)[] = MATCH_NEWS
): () => void {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const heard = () => {
		clearTimeout(timer);
		timer = setTimeout(ask, settleMs);
	};
	const stops = news.map((listen) => listen(heard));
	return () => {
		clearTimeout(timer);
		for (const stop of stops) {
			stop();
		}
	};
}

/** When the season of the page is over, or null: it has no last day, or it
 * is over already and the API still has it. */
export function seasonTurnsAt(
	endDate: string | null | undefined,
	now: number
): number | null {
	const at = Date.parse(`${endDate}T00:00:00Z`) + DAY_MS;
	return at > now ? at + TURN_OVER_MS : null;
}

export function useRecordRefresh({
	enabled,
	onFresh,
	season,
	signedIn,
}: {
	/** The page holds an answer of the API and has a network. */
	enabled: boolean;
	onFresh: (record: FreshRecord) => void;
	season: PortalSnapshot["season"];
	signedIn: boolean;
}): void {
	const show = useRef(onFresh);
	show.current = onFresh;
	const { endDate } = season;
	useEffect(() => {
		if (!enabled) {
			return;
		}
		const controller = new AbortController();
		const ask = () => {
			readRecord(signedIn, controller.signal).then((record) => {
				if (record && !controller.signal.aborted) {
					show.current(record);
				}
			});
		};
		const turnsAt = seasonTurnsAt(endDate, siteNow());
		const stops = [
			// A guest's page has no record: only the season changes on it.
			...(signedIn
				? [askOnTabReturn(ask, RETURN_EVERY_MS), askAfterMatchNews(ask)]
				: []),
			...(turnsAt === null ? [] : [atSiteTime(turnsAt, ask)]),
		];
		return () => {
			controller.abort();
			for (const stop of stops) {
				stop();
			}
		};
	}, [enabled, endDate, signedIn]);
}
