"use client";

// The Recent records view of the records hub, and the short feed beside the
// mission boards: new records, season records and first clears. A board
// (board-gate.tsx): with no entry, nothing. The view says when its entries
// are on their way or did not come (records-wait.tsx).

import type { TimerFeedEntry } from "@renown/game-data";
import { formatTimeDelta, TIMER_CATEGORY_LABELS } from "@renown/game-data";
import { useTimeZone } from "@/lib/time-zone/store";
import { Board } from "../board-gate";
import { parseTimerFeed, recordsHref, timeAgo } from "../timer-view";
import { useTimerAnswer } from "../use-timer";
import { RecordsLink, RunTime, SquadNames, TrackChip } from "./records-parts";
import { holderLine } from "./records-view-helpers";
import { RecordsWait, waits } from "./records-wait";
import { Breakable, Rule } from "./shared";

const KIND_LABELS: Readonly<Record<TimerFeedEntry["kind"], string>> = {
	"first-clear": "First clear",
	record: "New record",
	"season-record": "Season record",
};

function FeedRow({
	compact,
	entry,
	mySteamId,
	now,
}: {
	compact: boolean;
	entry: TimerFeedEntry;
	mySteamId: string | null;
	now: number;
}) {
	const zone = useTimeZone();
	return (
		<RecordsLink
			className={`rn-row rc-feed ${compact ? "is-compact" : ""}`}
			href={recordsHref({ kind: "run", runId: entry.runId })}
		>
			<span className="rc-feed__kind" data-kind={entry.kind}>
				{KIND_LABELS[entry.kind]}
			</span>
			<span className="rn-row__name">
				<span className="rc-feed__title">
					<span>
						<Breakable text={entry.title} />
					</span>
					{compact ? null : <TrackChip track={entry.track} />}
					{entry.category === "any" || compact ? null : (
						<span className="rc-feed__cat">
							{TIMER_CATEGORY_LABELS[entry.category]}
						</span>
					)}
				</span>
				<small>
					{compact ? (
						holderLine(entry)
					) : (
						<SquadNames squad={entry.squad} you={mySteamId} />
					)}
				</small>
			</span>
			<span className="rn-row__value">
				<RunTime ms={entry.timeMs} />
				<small>
					{entry.gainMs ? (
						<span className="rc-delta" data-sign="ahead">
							{formatTimeDelta(-entry.gainMs)}
						</span>
					) : (
						"First time"
					)}
					{compact ? ` · ${timeAgo(entry.finishedAt, now, zone)}` : null}
				</small>
				{compact ? null : (
					<small className="rc-show-phone">
						{timeAgo(entry.finishedAt, now, zone)}
					</small>
				)}
			</span>
			{compact ? null : (
				<span className="rc-feed__ago rc-hide-phone">
					{timeAgo(entry.finishedAt, now, zone)}
				</span>
			)}
		</RecordsLink>
	);
}

const useFeed = (limit: number) =>
	useTimerAnswer(`/recent?limit=${limit}`, parseTimerFeed);

/** The newest entries of the feed; empty until the API answers with some. */
export function useRecentFeed(limit: number): readonly TimerFeedEntry[] {
	return useFeed(limit).data ?? [];
}

/** The feed's rows: a board (board-gate.tsx), nothing while it has none. */
export function RecentRows({
	compact = false,
	entries,
	mySteamId,
	now,
}: {
	compact?: boolean;
	entries: readonly TimerFeedEntry[];
	mySteamId: string | null;
	now: number;
}) {
	return (
		<Board kind="timerFeed" rows={entries}>
			<ol className="rn-rows">
				{entries.map((entry) => (
					<li key={`${entry.runId}:${entry.kind}:${entry.category}`}>
						<FeedRow
							compact={compact}
							entry={entry}
							mySteamId={mySteamId}
							now={now}
						/>
					</li>
				))}
			</ol>
		</Board>
	);
}

/** The Recent records view: the last records, left out while there are none. */
export function RecentView({
	limit,
	mySteamId,
	now,
}: {
	limit: number;
	mySteamId: string | null;
	now: number;
}) {
	const load = useFeed(limit);
	const entries = load.data ?? [];
	return (
		<Board kind="timerFeed" rows={waits(load) ? 1 : entries}>
			<section aria-label="Recent records">
				<Rule>Recent records</Rule>
				<RecordsWait load={load} what="the recent records" />
				<RecentRows entries={entries} mySteamId={mySteamId} now={now} />
			</section>
		</Board>
	);
}
