import { describe, expect, test } from "bun:test";

import {
	chainStartDate,
	DEFAULT_SEASON,
	getPortalSnapshot,
	isCurrentSeasonProgress,
	resolveSeason,
	type SeasonConfig,
	seasonContractPeriod,
	upcomingSeasons,
} from "../src/index";

// A season saved without an end date: every season is one month.
const automated: SeasonConfig = {
	...DEFAULT_SEASON,
	endDate: null,
	id: "season-0",
	label: "Season 0 · The Foundry",
	mode: "automated",
	number: 0,
	startDate: "2026-08-01",
};

const at = (iso: string) => new Date(`${iso}T12:00:00Z`);

describe("season schedule", () => {
	test("manual mode leaves the season as the admin saved it", () => {
		const manual: SeasonConfig = { ...automated, mode: "manual" };
		expect(resolveSeason(manual, at("2027-03-15"))).toEqual(manual);
		const launch: SeasonConfig = { ...DEFAULT_SEASON, mode: "manual" };
		expect(resolveSeason(launch, at("2027-03-15"))).toEqual(launch);
		expect(upcomingSeasons(manual, at("2027-03-15"))).toEqual([]);
	});

	test("automated mode keeps the saved season for its first month", () => {
		const season = resolveSeason(automated, at("2026-08-20"));
		expect(season.id).toBe("season-0");
		expect(season.label).toBe(automated.label);
		expect(season.number).toBe(0);
		expect(season.startDate).toBe("2026-08-01");
		expect(season.endDate).toBe("2026-08-31");
	});

	test("automated mode starts a new season every calendar month", () => {
		const season = resolveSeason(automated, at("2026-11-29"));
		expect(season.number).toBe(3);
		expect(season.id).toBe("season-3");
		expect(season.label).toBe("Season 3 · November 2026");
		expect(season.startDate).toBe("2026-11-01");
		expect(season.endDate).toBe("2026-11-30");
		expect(resolveSeason(automated, at("2026-12-01")).label).toBe(
			"Season 4 · Smissmas 2026"
		);
		expect(resolveSeason(automated, at("2027-02-10")).endDate).toBe(
			"2027-02-28"
		);
	});

	test("a season changes exactly at 00:00 UTC on its start day", () => {
		expect(
			resolveSeason(automated, new Date("2026-11-30T23:59:59Z")).number
		).toBe(3);
		expect(
			resolveSeason(automated, new Date("2026-12-01T00:00:00Z")).number
		).toBe(4);
	});

	test("a start day past the end of a short month uses that month's last day", () => {
		const late: SeasonConfig = { ...automated, startDate: "2027-01-31" };
		const february = resolveSeason(late, at("2027-02-28"));
		expect(february.startDate).toBe("2027-02-28");
		expect(february.endDate).toBe("2027-03-30");
		expect(resolveSeason(late, at("2027-03-31")).startDate).toBe("2027-03-31");
	});

	test("before the saved start date the saved season is shown", () => {
		const future: SeasonConfig = { ...automated, startDate: "2027-01-01" };
		const season = resolveSeason(future, at("2026-11-29"));
		expect(season.id).toBe(future.id);
		expect(season.startDate).toBe("2027-01-01");
		expect(season.endDate).toBe("2027-01-31");
	});

	test("seasons follow on without gaps or overlaps for two years", () => {
		let previous = resolveSeason(automated, at("2026-08-01"));
		for (let step = 0; step < 24; step++) {
			const [next] = upcomingSeasons(automated, at(previous.startDate), 1);
			expect(next).toBeDefined();
			if (!(next && previous.endDate)) {
				return;
			}
			const dayAfterEnd = new Date(
				Date.parse(`${previous.endDate}T00:00:00Z`) + 86_400_000
			);
			expect(next.startDate).toBe(dayAfterEnd.toISOString().slice(0, 10));
			expect(next.number).toBe(previous.number + 1);
			previous = next;
		}
	});

	test("the portal snapshot carries the season in force", () => {
		const snapshot = getPortalSnapshot(at("2026-12-15"), { season: automated });
		expect(snapshot.season.number).toBe(4);
		expect(snapshot.season.endDate).toBe("2026-12-31");
		const launch = getPortalSnapshot(at("2026-12-15")).season;
		expect(launch.id).toBe("season-1");
		expect(launch.endDate).toBe("2027-01-15");
		expect(getPortalSnapshot(at("2027-01-20")).season.label).toBe(
			"Season 2 · January 2027"
		);
	});

	test("progress counts only in the season it was tagged with", () => {
		// Untagged preseason progress never counts in the launch season.
		expect(isCurrentSeasonProgress(undefined, DEFAULT_SEASON.number)).toBe(
			false
		);
		expect(isCurrentSeasonProgress(3, 3)).toBe(true);
		expect(isCurrentSeasonProgress(2, 3)).toBe(false);
		// Untagged progress is from Season 0.
		expect(isCurrentSeasonProgress(undefined, 0)).toBe(true);
		expect(isCurrentSeasonProgress(undefined, 3)).toBe(false);
		expect(isCurrentSeasonProgress("3", 3)).toBe(false);
		expect(seasonContractPeriod(3)).toBe("season-3");
	});
});

describe("the launch season runs to its own end date", () => {
	const launch: SeasonConfig = DEFAULT_SEASON;
	const clock = (iso: string) => new Date(iso);

	test("is Season 1 · Smissmas, automated, 1 December to 15 January", () => {
		expect(launch).toMatchObject({
			endDate: "2027-01-15",
			id: "season-1",
			label: "Season 1 · Smissmas",
			mode: "automated",
			number: 1,
			startDate: "2026-12-01",
		});
		expect(chainStartDate(launch)).toBe("2027-01-16");
	});

	test("before its start it is shown as saved", () => {
		expect(resolveSeason(launch, at("2026-11-30"))).toEqual(launch);
		expect(resolveSeason(launch, at("2026-09-01"))).toEqual(launch);
	});

	test("during it and on its last day it is the saved season", () => {
		expect(resolveSeason(launch, at("2026-12-20"))).toEqual(launch);
		expect(resolveSeason(launch, at("2027-01-01"))).toEqual(launch);
		expect(resolveSeason(launch, at("2027-01-15"))).toEqual(launch);
	});

	test("the day after, monthly seasons start, numbered on", () => {
		const next = resolveSeason(launch, at("2027-01-16"));
		expect(next).toMatchObject({
			endDate: "2027-02-15",
			id: "season-2",
			label: "Season 2 · January 2027",
			number: 2,
			startDate: "2027-01-16",
		});
		expect(resolveSeason(launch, at("2027-02-15")).number).toBe(2);
		expect(resolveSeason(launch, at("2027-02-16"))).toMatchObject({
			endDate: "2027-03-15",
			id: "season-3",
			startDate: "2027-02-16",
		});
	});

	test("months later the chain still counts from the end date", () => {
		expect(resolveSeason(launch, at("2027-12-25"))).toMatchObject({
			endDate: "2028-01-15",
			label: "Season 13 · Smissmas 2027",
			number: 13,
			startDate: "2027-12-16",
		});
		expect(resolveSeason(launch, at("2028-02-29")).startDate).toBe(
			"2028-02-16"
		);
	});

	test("an end date at the end of a short month", () => {
		const february: SeasonConfig = { ...launch, endDate: "2027-02-28" };
		expect(chainStartDate(february)).toBe("2027-03-01");
		expect(resolveSeason(february, at("2027-02-28")).id).toBe("season-1");
		expect(resolveSeason(february, at("2027-03-01"))).toMatchObject({
			endDate: "2027-03-31",
			number: 2,
			startDate: "2027-03-01",
		});
		// An end on the 30th: the chain starts on the 31st, the last day in
		// shorter months.
		const thirty: SeasonConfig = { ...launch, endDate: "2027-01-30" };
		expect(resolveSeason(thirty, at("2027-01-31")).endDate).toBe("2027-02-27");
		expect(resolveSeason(thirty, at("2027-02-28")).startDate).toBe(
			"2027-02-28"
		);
		expect(resolveSeason(thirty, at("2027-03-31")).startDate).toBe(
			"2027-03-31"
		);
	});

	test("it changes exactly at 00:00 UTC after its last day", () => {
		expect(resolveSeason(launch, clock("2026-11-30T23:59:59Z")).number).toBe(1);
		expect(
			resolveSeason(launch, clock("2027-01-15T23:59:59.999Z")).number
		).toBe(1);
		expect(resolveSeason(launch, clock("2027-01-16T00:00:00Z")).number).toBe(2);
		expect(resolveSeason(launch, clock("2027-02-15T23:59:59Z")).number).toBe(2);
		expect(resolveSeason(launch, clock("2027-02-16T00:00:00Z")).number).toBe(3);
	});

	test("a later end date moves the chain with it", () => {
		const slipped: SeasonConfig = {
			...launch,
			endDate: "2027-01-31",
			startDate: "2026-12-20",
		};
		expect(resolveSeason(slipped, at("2027-01-20")).id).toBe("season-1");
		expect(resolveSeason(slipped, at("2027-02-01")).startDate).toBe(
			"2027-02-01"
		);
	});

	test("an end date before the start is ignored: a month as before", () => {
		const broken: SeasonConfig = { ...launch, endDate: "2026-11-01" };
		expect(chainStartDate(broken)).toBeNull();
		expect(resolveSeason(broken, at("2026-12-10")).endDate).toBe("2026-12-31");
		expect(resolveSeason(broken, at("2027-01-10")).number).toBe(2);
	});

	test("the upcoming seasons follow on without gaps", () => {
		const [second, third] = upcomingSeasons(launch, at("2026-12-10"), 2);
		expect(second?.startDate).toBe("2027-01-16");
		expect(third?.startDate).toBe("2027-02-16");
		let previous = resolveSeason(launch, at("2026-12-01"));
		for (let step = 0; step < 15; step++) {
			const [next] = upcomingSeasons(launch, at(previous.startDate), 1);
			if (!(next && previous.endDate)) {
				throw new Error("The chain stopped");
			}
			const dayAfterEnd = new Date(
				Date.parse(`${previous.endDate}T00:00:00Z`) + 86_400_000
			);
			expect(next.startDate).toBe(dayAfterEnd.toISOString().slice(0, 10));
			expect(next.number).toBe(previous.number + 1);
			previous = next;
		}
	});

	test("Admin's start day applies to the seasons after it", () => {
		const season = resolveSeason(launch, at("2027-02-10"), { startDay: 1 });
		expect(season.startDate).toBe("2027-02-01");
		expect(season.number).toBe(3);
		expect(
			resolveSeason(launch, at("2027-01-20"), { startDay: 1 })
		).toMatchObject({
			endDate: "2027-01-31",
			startDate: "2027-01-16",
		});
	});
});
