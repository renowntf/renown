"use client";

// Admin's season schedule: manual dates, or automated seasons of one month
// each numbered on from the first. resolveSeason and upcomingSeasons in
// game-data say which season runs now and which come next.
// The season also holds the pass's premium column switch (Renown Plus):
// hidden while Plus is not on sale, on the day it is sold.

import {
	premiumColumnOf,
	resolveSeason,
	type SeasonConfig,
	upcomingSeasons,
} from "@renown/game-data";
import { type ChangeEvent, type ComponentProps, useCallback } from "react";

import { type DropdownOption, TfDropdown } from "../portal/tf-dropdown";
import type { AdminCommunityMaps } from "./admin-community-maps";

const SCHEDULES: DropdownOption<string>[] = [
	{ label: "Manual", value: "manual" },
	{ label: "Automated (1 month each)", value: "automated" },
];

const PREMIUM_COLUMNS: DropdownOption<string>[] = [
	{ label: "Hidden", value: "hidden" },
	{ label: "On", value: "on" },
];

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
	const setField = useCallback(
		(field: string, value: string) => {
			setConfig((current) => ({
				...current,
				season: {
					...current.season,
					...seasonChange(field, value, current.season),
				},
			}));
		},
		[setConfig]
	);
	const onFieldChange = useCallback(
		(event: ChangeEvent<HTMLInputElement>) =>
			setField(event.target.id, event.target.value),
		[setField]
	);

	return (
		<section className="rn-panel admin-section">
			<div className="admin-section__heading">
				<div>
					<p className="rn-eyebrow">Season</p>
					<h2>{currentSeason.label}</h2>
				</div>
				<TfDropdown
					label="Schedule"
					onChange={(next) => setField("season-mode", next)}
					options={SCHEDULES}
					size="sm"
					value={config.season.mode ?? "manual"}
				/>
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
				<TfDropdown
					label="Pass premium column"
					onChange={(next) => setField("premium-column", next)}
					options={
						// "on" is for the day Plus is sold; nothing grants it yet.
						premiumColumnOf(config.season) === "on"
							? PREMIUM_COLUMNS
							: PREMIUM_COLUMNS.slice(0, 1)
					}
					size="sm"
					value={premiumColumnOf(config.season)}
				/>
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
