import {
	AOT_ROUTES,
	MAPS,
	MVM_MISSIONS,
	PLAYLIST_IDS,
	TIMER_ALL_TIME,
} from "@renown/game-data";
import type { MetadataRoute } from "next";

import {
	MAPS_HREF,
	recordsHref,
	timerMissionId,
} from "@/components/records-routes";
import {
	parseTimerFeed,
	parseTimerIndex,
	parseTimerRanking,
} from "@/components/timer-parse";
import { readApi } from "@/lib/server-api";
import { siteUrl } from "@/lib/site";

// Every public page a search engine should know: the front pages, each
// playlist, each stock map's profile and each stock mission's board, then the
// top mercs and the record runs as the API lists them. Workshop maps are off
// by default, so they are left out until they are switched on. Personal
// screens (Stats, Items, Locker, Loadout) say noindex and stay out; so does
// /expeditions, whose canonical page is /play/expeditions.

/** Rebuilt at most once an hour on its own; the live part follows readApi's
 *  five-minute cache, so new records and mercs can show up sooner. */
export const revalidate = 3600;

/** At most this many merc and run addresses together. */
const MAX_LIVE = 200;
const MAX_MERCS = 100;

/** The top mercs of the all-time ranking and the runs behind each board's
 *  records and the recent record feed. Empty when the API does not answer:
 *  readApi gives up after a short timeout, so the sitemap never hangs. */
async function livePaths(): Promise<{
	mercs: string[];
	runs: { finishedAt: string | null; path: string }[];
}> {
	const ranking = new URLSearchParams({
		limit: String(MAX_MERCS),
		offset: "0",
		period: TIMER_ALL_TIME,
	});
	const [top, index, feed] = await Promise.all([
		readApi(`/api/renown/timer/ranking?${ranking}`, parseTimerRanking),
		readApi("/api/renown/timer", parseTimerIndex),
		readApi("/api/renown/timer/recent?limit=50", parseTimerFeed),
	]);
	const mercs = [...new Set((top?.rows ?? []).map((row) => row.steamId))].slice(
		0,
		MAX_MERCS
	);
	// A finished run never changes, so the moment it finished is its last
	// change. The parser fills a missing date with 1970; that one is dropped.
	const runs = new Map<string, string | null>();
	const keep = (runId: string, finishedAt: string) => {
		if (!runs.has(runId)) {
			runs.set(runId, Date.parse(finishedAt) > 0 ? finishedAt : null);
		}
	};
	for (const mission of index?.missions ?? []) {
		for (const row of [mission.record, mission.seasonRecord]) {
			if (row) {
				keep(row.runId, row.finishedAt);
			}
		}
	}
	for (const entry of feed ?? []) {
		keep(entry.runId, entry.finishedAt);
	}
	return {
		mercs: mercs.map((steamId) => recordsHref({ kind: "player", steamId })),
		runs: [...runs]
			.slice(0, MAX_LIVE - mercs.length)
			.map(([runId, finishedAt]) => ({
				finishedAt,
				path: recordsHref({ kind: "run", runId }),
			})),
	};
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
	// No lastModified on pages whose change date is not known: a date that is
	// always "now" teaches search engines to ignore it.
	const page = (
		path: string,
		priority: number,
		changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"],
		lastModified?: string
	) => ({
		changeFrequency,
		...(lastModified ? { lastModified } : {}),
		priority,
		url: siteUrl(path),
	});

	const boards = [
		...MVM_MISSIONS.map((mission) => mission.popfile),
		...AOT_ROUTES.map((route) => route.popfile),
	].map((popfile) =>
		page(
			`/records/${encodeURIComponent(timerMissionId(popfile))}`,
			0.6,
			"daily"
		)
	);
	const live = await livePaths();

	return [
		page("/", 1, "daily"),
		page("/enlist", 0.9, "weekly"),
		page("/season-0", 0.9, "weekly"),
		page("/attack-on-teufort", 0.8, "weekly"),
		page("/community", 0.7, "daily"),
		page("/brand", 0.4, "monthly"),
		page("/play", 0.8, "daily"),
		...PLAYLIST_IDS.map((playlist) => page(`/play/${playlist}`, 0.8, "daily")),
		page("/records", 0.8, "hourly"),
		page("/contracts", 0.6, "daily"),
		page("/event", 0.5, "daily"),
		page("/pass", 0.6, "weekly"),
		page("/mann-co", 0.5, "weekly"),
		page(MAPS_HREF, 0.7, "weekly"),
		...MAPS.filter((map) => map.source !== "workshop").map((map) =>
			page(`/records/map/${encodeURIComponent(map.id)}`, 0.6, "weekly")
		),
		...boards,
		...live.mercs.map((path) => page(path, 0.4, "daily")),
		...live.runs.map((run) =>
			page(run.path, 0.3, "monthly", run.finishedAt ?? undefined)
		),
	];
}
