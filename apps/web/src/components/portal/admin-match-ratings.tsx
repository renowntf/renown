"use client";

// The admin board of end-of-match ratings (GET /api/renown/admin/match-ratings):
// every answer to "How was that match?" summed up, by mission, playlist,
// modifier and outcome. The board stays away when the answer is missing: an
// older API, or an account without the admin role.

import { env } from "@renown/env/web";
import { useEffect, useState } from "react";

import type { CrowdRating } from "../use-mission-ratings";
import { RatingStars } from "./rating-stars";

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

interface Summary {
	byMission: Group[];
	byModifier: Group[];
	byOutcome: Group[];
	byPlaylist: Group[];
	modifiers?: { id: string; label: string }[];
	total: Tally;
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

export function parseRatingSummary(value: unknown): Summary | null {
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
	return {
		byMission,
		byModifier,
		byOutcome,
		byPlaylist,
		modifiers: Array.isArray(answer.modifiers)
			? (answer.modifiers as { id: string; label: string }[])
			: [],
		total: answer.total,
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
						<td>{row.tally.very_good}</td>
						<td>{row.tally.good}</td>
						<td>{row.tally.bad}</td>
						<td>
							<RatingStars rating={asRating(row.key, row.tally)} size="sm" />
						</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

export function AdminMatchRatings() {
	const [summary, setSummary] = useState<Summary | null>(null);
	useEffect(() => {
		const controller = new AbortController();
		fetch(
			new URL("/api/renown/admin/match-ratings", env.NEXT_PUBLIC_SERVER_URL),
			{
				credentials: "include",
				signal: controller.signal,
			}
		)
			.then((response) => (response.ok ? response.json() : null))
			.then((answer: unknown) => setSummary(parseRatingSummary(answer)))
			.catch(() => undefined);
		return () => controller.abort();
	}, []);
	if (!summary) {
		return null;
	}
	const modifierLabel = (key: string) =>
		summary.modifiers?.find((modifier) => modifier.id === key)?.label ??
		(key === "none" ? "No modifiers" : key);
	const plain = (key: string) => (key === "none" ? "None" : key);
	return (
		<section className="rn-panel admin-section rt-admin">
			<div className="admin-section__heading">
				<div>
					<p className="rn-eyebrow">How was that match?</p>
					<h2>Match ratings</h2>
				</div>
			</div>
			<ul className="rt-admin__totals">
				<li>
					<b>{summary.total.count}</b>Ratings
				</li>
				<li>
					<b>{summary.total.very_good}</b>Very good
				</li>
				<li>
					<b>{summary.total.good}</b>Good
				</li>
				<li>
					<b>{summary.total.bad}</b>Bad
				</li>
				<li>
					<RatingStars
						empty="No ratings yet"
						rating={
							summary.total.count > 0 ? asRating("total", summary.total) : null
						}
						spread
					/>
				</li>
			</ul>
			<div className="rt-admin__groups">
				<GroupTable caption="Missions" label={plain} rows={summary.byMission} />
				<GroupTable
					caption="Playlists"
					label={plain}
					rows={summary.byPlaylist}
				/>
				<GroupTable
					caption="Modifiers"
					label={modifierLabel}
					rows={summary.byModifier}
				/>
				<GroupTable
					caption="Outcome"
					label={(key) => (key === "won" ? "Won" : "Lost")}
					rows={summary.byOutcome}
				/>
			</div>
		</section>
	);
}
