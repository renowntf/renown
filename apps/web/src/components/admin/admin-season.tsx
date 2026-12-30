"use client";

// Admin's season schedule: manual dates, or automated seasons numbered on
// from the first, which runs to its own end date when it has one.
// resolveSeason and upcomingSeasons in game-data say which season runs now
// and which come next, with the length and day of the season tunables.
// The season also holds the pass's premium column switch (Renown Plus):
// hidden while Plus is not on sale, on the day it is sold.

import {
	chainStartDate,
	effectiveTunables,
	premiumColumnOf,
	resolveSeason,
	type SeasonConfig,
	type SeasonSchedule,
	seasonScheduleWith,
	upcomingSeasons,
} from "@renown/game-data";
import { type ChangeEvent, type ComponentProps, useCallback } from "react";

import { type DropdownOption, TfDropdown } from "../portal/tf-dropdown";
import type { AdminCommunityMaps } from "./admin-community-maps";

const SCHEDULES: DropdownOption<string>[] = [
	{ label: "Manual", value: "manual" },
	{ label: "Automated", value: "automated" },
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

/** "every month on day 16 (UTC)": when the seasons after the first start. */
function everyWords(season: SeasonConfig, schedule: SeasonSchedule): string {
	const months = schedule.lengthMonths ?? 1;
	const day =
		schedule.startDay ||
		Number((chainStartDate(season) ?? season.startDate).slice(8, 10));
	const often = months === 1 ? "month" : `${months} months`;
	return `every ${often} on day ${day} (UTC)`;
}

export function AdminSeason({ config, setConfig }: SectionProps) {
	const automated = config.season.mode === "automated";
	const schedule = seasonScheduleWith(
		effectiveTunables(config),
		config.tunables
	);
	const now = new Date();
	const currentSeason = resolveSeason(config.season, now, schedule);
	const nextSeasons = upcomingSeasons(config.season, now, 3, schedule);
	const [second] = upcomingSeasons(
		config.season,
		new Date(`${config.season.startDate}T00:00:00Z`),
		1,
		schedule
	);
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
					{automated ? "First season ends" : "End date"}
					<input
						id="end-date"
						onChange={onFieldChange}
						type="date"
						value={config.season.endDate ?? ""}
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
			{automated && second ? (
				<p className="rn-lede">
					The season after {config.season.label} starts on {second.startDate},
					then a new one starts {everyWords(config.season, schedule)}. Without
					an end date, the first season is as long as the others. Season levels,
					season contracts and the season leaderboard start fresh each time.
					Now: {currentSeason.label}, {currentSeason.startDate} to{" "}
					{currentSeason.endDate}. Next:{" "}
					{nextSeasons
						.map((season) => `${season.label} from ${season.startDate}`)
						.join("; ")}
					.
				</p>
			) : null}
		</section>
	);
}
