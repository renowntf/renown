import { describe, expect, test } from "bun:test";

import {
	collectorStanding,
	collectorLevelWith,
	DEFAULT_TUNABLES,
	EMPTY_COLLECTOR_BREAKDOWN,
	effectiveTunables,
	resolveSeason,
	type SeasonConfig,
	SERVICE_BADGE_MAX_YEARS,
	SERVICE_BADGE_XP,
	seasonScheduleWith,
	upcomingSeasons,
} from "../src/index";

// The tunables whose rules live only in this worktree's game-data
// (season-schedule.ts, service-years.ts, collector-progress.ts). Example
// data only.

const AUTOMATED: SeasonConfig = {
	endDate: null,
	id: "season-0",
	label: "Season 0",
	mode: "automated",
	number: 0,
	passLevels: 100,
	startDate: "2026-08-01",
};

describe("Tunables in this worktree's rules", () => {
	test("service badge defaults are the constants", () => {
		expect(DEFAULT_TUNABLES.serviceBadges).toEqual({
			maxYears: SERVICE_BADGE_MAX_YEARS,
			xp: SERVICE_BADGE_XP,
		});
	});

	test("the default schedule resolves every season as before", () => {
		const schedule = seasonScheduleWith(DEFAULT_TUNABLES);
		for (let month = 0; month < 40; month++) {
			for (const day of [1, 15, 28]) {
				const at = new Date(Date.UTC(2026, 7 + month, day, 12));
				expect(resolveSeason(AUTOMATED, at, schedule)).toEqual(
					resolveSeason(AUTOMATED, at)
				);
				const late = { ...AUTOMATED, startDate: "2026-08-31" };
				expect(resolveSeason(late, at, schedule)).toEqual(
					resolveSeason(late, at)
				);
			}
		}
		const now = new Date("2026-11-30T00:00:00Z");
		expect(upcomingSeasons(AUTOMATED, now, 3, schedule)).toEqual(
			upcomingSeasons(AUTOMATED, now, 3)
		);
	});

	test("Admin's schedule: length, start day, names and themes", () => {
		const overrides = {
			seasons: {
				lengthMonths: 3,
				monthNames: [
					...DEFAULT_TUNABLES.seasons.monthNames.slice(0, 11),
					"Frostfall",
				],
				monthThemes: Array.from({ length: 12 }, () => "summer"),
				startDay: 5,
			},
		};
		const schedule = seasonScheduleWith(
			effectiveTunables({ tunables: overrides }),
			overrides
		);
		const season = resolveSeason(
			AUTOMATED,
			new Date("2026-12-20T00:00:00Z"),
			schedule
		);
		expect(season.number).toBe(1);
		expect(season.startDate).toBe("2026-11-05");
		expect(season.endDate).toBe("2027-02-04");
		expect(season.theme).toBe("summer");
		const named = resolveSeason(
			{ ...AUTOMATED, startDate: "2026-09-01" },
			new Date("2026-12-20T00:00:00Z"),
			{ lengthMonths: 1, monthNames: overrides.seasons.monthNames }
		);
		expect(named.label).toBe("Season 3 · Frostfall 2026");
	});

	test("the Collector standing with the default curve is unchanged", () => {
		expect(
			collectorStanding("x", EMPTY_COLLECTOR_BREAKDOWN, [5], (points) =>
				collectorLevelWith(points)
			)
		).toEqual(collectorStanding("x", EMPTY_COLLECTOR_BREAKDOWN, [5]));
	});
});
