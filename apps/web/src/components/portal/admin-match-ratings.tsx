"use client";

// The admin board of end-of-match ratings (GET /api/renown/admin/match-ratings):
// every answer to "How was the match?" and to "How was the mission?" summed up
// apart, each by mission, playlist, modifier and outcome. A rating from when
// there was one question counts on both boards.

import { isPlaylistId, playlistById } from "@renown/game-data";

import { LoadFailed, LoadWait } from "../admin/admin-wait";
import { useAdminRead } from "../admin/use-admin-read";
import type { CrowdRating } from "../use-mission-ratings";
import { RatingStars } from "./rating-stars";
import { knownMissionName } from "./run-mission-label";

interface Tally {
	bad: number;
	count: number;
	good: number;
	score: number;
	very_good: number;
}

interface Group {
	key: string;
	tally: Tally;
}

/** The match answers, or the mission's. */
interface Side {
	byMission: Group[];
	byModifier: Group[];
	byOutcome: Group[];
	byPlaylist: Group[];
	total: Tally;
}

interface Summary {
	match: Side;
	/** Null from an API that has one question only. */
	mission: Side | null;
	modifiers: { id: string; label: string }[];
}

function isTally(value: unknown): value is Tally {
	const tally = value as Partial<Tally> | null;
	return Boolean(
		tally &&
			typeof tally.count === "number" &&
			typeof tally.bad === "number" &&
			typeof tally.good === "number" &&
			typeof tally.very_good === "number"
	);
}

function groups(value: unknown): Group[] | null {
	if (!Array.isArray(value)) {
		return null;
	}
	return value.filter(
		(group): group is Group =>
			typeof group?.key === "string" && isTally(group?.tally)
	);
}

function parseSide(value: unknown): Side | null {
	if (!(value && typeof value === "object")) {
		return null;
	}
	const answer = value as Record<string, unknown>;
	const byMission = groups(answer.byMission);
	const byModifier = groups(answer.byModifier);
	const byOutcome = groups(answer.byOutcome);
	const byPlaylist = groups(answer.byPlaylist);
	if (
		!(
			byMission &&
			byModifier &&
			byOutcome &&
			byPlaylist &&
			isTally(answer.total)
		)
	) {
		return null;
	}
	return { byMission, byModifier, byOutcome, byPlaylist, total: answer.total };
}

export function parseRatingSummary(value: unknown): Summary | null {
	const match = parseSide(value);
	if (!match) {
		return null;
	}
	const { mission, modifiers } = value as Record<string, unknown>;
	return {
		match,
		mission: parseSide(mission),
		modifiers: Array.isArray(modifiers)
			? (modifiers as { id: string; label: string }[])
			: [],
	};
}

function asRating(key: string, tally: Tally): CrowdRating {
	const average =
		tally.count > 0 ? (tally.good + tally.very_good * 2) / tally.count : 0;
	return {
		average,
		count: tally.count,
		distribution: {
			bad: tally.bad,
			good: tally.good,
			very_good: tally.very_good,
		},
		id: key,
		stars: Math.round((1 + average * 2) * 10) / 10,
	};
}

function GroupTable({
	caption,
	label,
	rows,
}: {
	caption: string;
	label: (key: string) => string;
	rows: readonly Group[];
}) {
	return (
		<table>
			<caption>{caption}</caption>
			<thead>
				<tr>
					<th scope="col">Name</th>
					<th scope="col">Very good</th>
					<th scope="col">Good</th>
					<th scope="col">Bad</th>
					<th scope="col">Rating</th>
				</tr>
			</thead>
			<tbody>
				{rows.map((row) => (
					<tr key={row.key}>
						<td>{label(row.key)}</td>
						<td>{shown(row.tally.very_good)}</td>
						<td>{shown(row.tally.good)}</td>
						<td>{shown(row.tally.bad)}</td>
						<td>
							<RatingStars rating={asRating(row.key, row.tally)} size="sm" />
						</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

/** The mission's own name; one the site does not know keeps its id. */
function missionLabel(key: string): string {
	return key === "none" ? "None" : (knownMissionName(key) ?? key);
}

function playlistLabel(key: string): string {
	if (key === "none") {
		return "None";
	}
	return isPlaylistId(key) ? playlistById(key).label : key;
}

function shown(count: number): string {
	return count.toLocaleString("en-US");
}

function RatingBoard({
	modifierLabel,
	side,
	title,
}: {
	modifierLabel: (key: string) => string;
	side: Side;
	title: string;
}) {
	const { total } = side;
	return (
		<section className="rn-panel admin-section rt-admin">
			<div className="admin-section__heading">
				<div>
					<h2>{title}</h2>
				</div>
			</div>
			<ul className="rt-admin__totals">
				<li>
					<b>{shown(total.count)}</b>Ratings
				</li>
				<li>
					<b>{shown(total.very_good)}</b>Very good
				</li>
				<li>
					<b>{shown(total.good)}</b>Good
				</li>
				<li>
					<b>{shown(total.bad)}</b>Bad
				</li>
				<li>
					<RatingStars
						empty="No ratings yet"
						rating={total.count > 0 ? asRating("total", total) : null}
						spread
					/>
				</li>
			</ul>
			<div className="rt-admin__groups">
				<GroupTable
					caption="Missions"
					label={missionLabel}
					rows={side.byMission}
				/>
				<GroupTable
					caption="Playlists"
					label={playlistLabel}
					rows={side.byPlaylist}
				/>
				<GroupTable
					caption="Modifiers"
					label={modifierLabel}
					rows={side.byModifier}
				/>
				<GroupTable
					caption="Outcome"
					label={(key) => (key === "won" ? "Won" : "Lost")}
					rows={side.byOutcome}
				/>
			</div>
		</section>
	);
}

export function AdminMatchRatings() {
	const {
		data: summary,
		failed,
		reload,
	} = useAdminRead("/api/renown/admin/match-ratings", parseRatingSummary);
	if (!summary) {
		return failed ? <LoadFailed onRetry={reload} /> : <LoadWait />;
	}
	const modifierLabel = (key: string) =>
		summary.modifiers.find((modifier) => modifier.id === key)?.label ??
		(key === "none" ? "No modifiers" : key);
	return (
		<>
			<RatingBoard
				modifierLabel={modifierLabel}
				side={summary.match}
				title="Match ratings"
			/>
			{summary.mission ? (
				<RatingBoard
					modifierLabel={modifierLabel}
					side={summary.mission}
					title="Mission ratings"
				/>
			) : null}
		</>
	);
}
