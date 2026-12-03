"use client";

// The Recent records view of the records hub, and the short feed beside the
// mission boards: new records, season records and first clears.

import type { TimerFeedEntry } from "@renown/game-data";
import { formatTimeDelta, TIMER_CATEGORY_LABELS } from "@renown/game-data";

import { parseTimerFeed, recordsHref, timeAgo } from "../timer-view";
import { useTimerAnswer } from "../use-timer";
import {
	RecordsLink,
	RecordsLoading,
	RecordsUnavailable,
	RunTime,
	SquadNames,
	TrackChip,
} from "./records-parts";
import { holderLine } from "./records-view-helpers";
import { Breakable, EmptyState, Rule } from "./shared";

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
					{compact ? ` · ${timeAgo(entry.finishedAt, now)}` : null}
				</small>
				{compact ? null : (
					<small className="rc-show-phone">
						{timeAgo(entry.finishedAt, now)}
					</small>
				)}
			</span>
			{compact ? null : (
				<span className="rc-feed__ago rc-hide-phone">
					{timeAgo(entry.finishedAt, now)}
				</span>
			)}
		</RecordsLink>
	);
}

export function RecentView({
	compact = false,
	limit,
	mySteamId,
	now,
}: {
	compact?: boolean;
	limit: number;
	mySteamId: string | null;
	now: number;
}) {
	const feed = useTimerAnswer(`/recent?limit=${limit}`, parseTimerFeed);
	if (
		feed.status === "missing" ||
		feed.status === "error" ||
		feed.status === "offline"
	) {
		return <RecordsUnavailable status={feed.status} />;
	}
	let body = <RecordsLoading />;
	if (feed.data && feed.data.length > 0) {
		body = (
			<ol className="rn-rows">
				{feed.data.map((entry) => (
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
		);
	} else if (feed.data) {
		body = <EmptyState title="No records yet" />;
	}
	if (compact) {
		return body;
	}
	return (
		<section aria-label="Recent records">
			<Rule>Recent records</Rule>
			{body}
		</section>
	);
}
