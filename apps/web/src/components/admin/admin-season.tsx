"use client";

// Admin's season schedule: manual dates, or automated seasons of one month
// each numbered on from the first. resolveSeason and upcomingSeasons in
// game-data say which season runs now and which come next.
// The season also holds the pass's premium column switch (Renown Plus):
// hidden while Plus is not on sale, or greyed with its not on sale note.

import {
	premiumColumnOf,
	resolveSeason,
	upcomingSeasons,
} from "@renown/game-data";
import type { ComponentProps } from "react";

import type { AdminCommunityMaps } from "./admin-community-maps";

/** The props every admin config section takes. */
type SectionProps = ComponentProps<typeof AdminCommunityMaps>;

export function AdminSeason({ config, setConfig }: SectionProps) {
	const automated = config.season.mode === "automated";
	const currentSeason = resolveSeason(config.season);
	const nextSeasons = upcomingSeasons(config.season);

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
						onChange={(event) =>
							setConfig((current) => ({
								...current,
								season: {
									...current.season,
									mode:
										event.target.value === "automated" ? "automated" : "manual",
								},
							}))
						}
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
						onChange={(event) =>
							setConfig((current) => ({
								...current,
								season: {
									...current.season,
									startDate: event.target.value || current.season.startDate,
								},
							}))
						}
						type="date"
						value={config.season.startDate}
					/>
				</label>
				<label htmlFor="end-date">
					End date
					<input
						disabled={automated}
						id="end-date"
						onChange={(event) =>
							setConfig((current) => ({
								...current,
								season: {
									...current.season,
									endDate: event.target.value || null,
								},
							}))
						}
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
						onChange={(event) =>
							setConfig((current) => ({
								...current,
								season: {
									...current.season,
									premiumColumn: premiumColumnOf({
										premiumColumn: event.target.value,
									}),
								},
							}))
						}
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
