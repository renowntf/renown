"use client";

// Admin's season schedule: manual dates, or automated seasons of one month
// each numbered on from the first. resolveSeason and upcomingSeasons in
// game-data say which season runs now and which come next.
// The season also holds the pass's premium column switch (Renown Plus):
// hidden while Plus is not on sale, or greyed with its not on sale note.

import {
	premiumColumnOf,
	resolveSeason,
	type SeasonConfig,
	upcomingSeasons,
} from "@renown/game-data";
import { type ChangeEvent, type ComponentProps, useCallback } from "react";

import type { AdminCommunityMaps } from "./admin-community-maps";

/** The props every admin config section takes. */
type SectionProps = ComponentProps<typeof AdminCommunityMaps>;

/** What one field of the schedule changes in the season, keyed by its id. */
function seasonChange(
	field: string,
	value: string,
	season: SeasonConfig
): Partial<SeasonConfig> {
	switch (field) {
		case "season-mode":
			return { mode: value === "automated" ? "automated" : "manual" };
		case "start-date":
			return { startDate: value || season.startDate };
		case "end-date":
			return { endDate: value || null };
		case "premium-column":
			return { premiumColumn: premiumColumnOf({ premiumColumn: value }) };
		default:
			return {};
	}
}

export function AdminSeason({ config, setConfig }: SectionProps) {
	const automated = config.season.mode === "automated";
	const currentSeason = resolveSeason(config.season);
	const nextSeasons = upcomingSeasons(config.season);
	const onFieldChange = useCallback(
		(event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
			const { id, value } = event.target;
			setConfig((current) => ({
				...current,
				season: {
					...current.season,
					...seasonChange(id, value, current.season),
				},
			}));
		},
		[setConfig]
	);

	return (
		<section className="rn-panel admin-section">
			<div className="admin-section__heading">
				<div>
					<p className="rn-eyebrow">Season</p>
					<h2>{currentSeason.label}</h2>
				</div>
				<label htmlFor="season-mode">
					Schedule
					<select
						id="season-mode"
						onChange={onFieldChange}
						value={config.season.mode ?? "manual"}
					>
						<option value="manual">Manual</option>
						<option value="automated">Automated (1 month each)</option>
					</select>
				</label>
				<label htmlFor="start-date">
					{automated ? "First season starts" : "Start date"}
					<input
						id="start-date"
						onChange={onFieldChange}
						type="date"
						value={config.season.startDate}
					/>
				</label>
				<label htmlFor="end-date">
					End date
					<input
						disabled={automated}
						id="end-date"
						onChange={onFieldChange}
						type="date"
						value={
							(automated ? currentSeason.endDate : config.season.endDate) ?? ""
						}
					/>
				</label>
				<label htmlFor="premium-column">
					Pass premium column
					<select
						id="premium-column"
						onChange={onFieldChange}
						value={premiumColumnOf(config.season)}
					>
						<option value="hidden">Hidden (Renown Plus not on sale)</option>
						<option value="preview">Greyed, with a not on sale note</option>
						{/* "on" is for the day Plus is sold; nothing grants it yet. */}
						{premiumColumnOf(config.season) === "on" ? (
							<option value="on">On</option>
						) : null}
					</select>
				</label>
			</div>
			{automated ? (
				<p className="rn-lede">
					A new season starts every month on day{" "}
					{Number(config.season.startDate.slice(8, 10))} (UTC), numbered on from{" "}
					{config.season.label}. Season levels, season contracts and the season
					leaderboard start fresh each time. Now: {currentSeason.label},{" "}
					{currentSeason.startDate} to {currentSeason.endDate}. Next:{" "}
					{nextSeasons
						.map((season) => `${season.label} from ${season.startDate}`)
						.join("; ")}
					.
				</p>
			) : null}
		</section>
	);
}
