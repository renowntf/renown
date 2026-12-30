import {
	boardPathOpen,
	CREATORS_HREF,
	creatorHref,
	EVERY_AOT_ROUTE,
	MAPS,
	MVM_MISSIONS,
	PLAY_PATH,
	PLAYLIST_IDS,
	playlistPage,
	TIMER_ALL_TIME,
	WORKSHOP_CREATORS,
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

import { boardKinds, boardsKnown } from "@/lib/records-gate";
import { eventRunning } from "@/lib/season-event-load";
import { readApi } from "@/lib/server-api";
import { siteUrl } from "@/lib/site";
import { WORKSHOP_HREF } from "@/lib/site-links";

// Every public page a search engine should know: the front pages, each
// playlist, each stock map's profile and each stock mission's board, then the
// top mercs and the record runs as the API lists them. Workshop maps are off
// by default, so they are left out until they are switched on. Personal
// screens (Stats, Items, Locker, Loadout) say noindex and stay out; the old
// /expeditions is a redirect to /play/expeditions. A Records page is
// listed only while it is open (lib/records-gate.ts): a map with no run and
// a mission with no time answer 404, and so does Records with no board. The
// holiday event's page is listed only while the event runs.

/** Rebuilt at most every five minutes, so a board joins the list soon after
 *  its first row; the live part follows readApi's five-minute cache. */
export const revalidate = 300;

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
		mercs,
		runs: [...runs]
			.slice(0, MAX_LIVE - mercs.length)
			.map(([runId, finishedAt]) => ({
				finishedAt,
				path: recordsHref({ kind: "run", runId }),
			})),
	};
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
	const live = (await boardKinds()).timer
		? await livePaths()
		: { mercs: [], runs: [] };
	const [known, eventOn] = await Promise.all([
		boardsKnown(live.mercs),
		eventRunning(),
	]);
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
		...EVERY_AOT_ROUTE.map((route) => route.popfile),
	].map((popfile) =>
		page(
			`/records/${encodeURIComponent(timerMissionId(popfile))}`,
			0.6,
			"daily"
		)
	);

	const entries = [
		page("/", 1, "daily"),
		page("/enlist", 0.9, "weekly"),
		page("/season-0", 0.9, "weekly"),
		page("/brand", 0.4, "monthly"),
		page("/apply", 0.4, "monthly"),
		page(CREATORS_HREF, 0.5, "weekly"),
		page("/creators/submit", 0.4, "monthly"),
		...WORKSHOP_CREATORS.map((creator) =>
			page(creatorHref(creator.steamId), 0.4, "weekly")
		),
		page(WORKSHOP_HREF, 0.6, "monthly"),
		page(PLAY_PATH, 0.8, "daily"),
		...PLAYLIST_IDS.map((playlist) =>
			page(playlistPage(playlist), 0.8, "daily")
		),
		page("/live", 0.6, "daily"),
		page("/records", 0.8, "hourly"),
		page("/contracts", 0.6, "daily"),
		...(eventOn ? [page("/event", 0.5, "daily")] : []),
		page("/pass", 0.6, "weekly"),
		page("/mann-co", 0.5, "weekly"),
		page(MAPS_HREF, 0.7, "weekly"),
		...MAPS.map((map) =>
			page(`/records/map/${encodeURIComponent(map.id)}`, 0.6, "weekly")
		),
		...boards,
		...live.mercs.map((steamId) =>
			page(recordsHref({ kind: "player", steamId }), 0.4, "daily")
		),
		...live.runs.map((run) =>
			page(run.path, 0.3, "monthly", run.finishedAt ?? undefined)
		),
	];
	return entries.filter((entry) =>
		boardPathOpen(new URL(entry.url).pathname, known)
	);
}
