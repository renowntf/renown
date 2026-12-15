// The Medals chapter: season medals, Smissmas stamps, season grades and the
// Years of service medals.

import type { PortalSnapshot } from "@renown/game-data";
import {
	COLLECTOR_POINTS,
	getSeasonLevelBadge,
	isSmissmasContract,
	SERVICE_BADGE_YEARS,
	SMISSMAS_EMBLEMS,
	serviceBadge,
	serviceRecord,
} from "@renown/game-data";

import { gradeBadge } from "../badge-3d/badge-picture";
import { objectiveLine, progressLine } from "../playlist-data";
import type { BookChapter, BookItem } from "./collector-book-types";
import { formatNumber } from "./shared";

const GRADE_LEVELS = [1, 26, 51, 76] as const;

/** The day a merc's Nth service year was struck. */
function anniversaryOf(since: string, year: number): Date {
	const at = new Date(since);
	at.setUTCFullYear(at.getUTCFullYear() + year);
	return at;
}

function formatDate(date: Date): string {
	return date.toLocaleDateString("en-GB", {
		day: "numeric",
		month: "short",
		year: "numeric",
	});
}

export function medalsChapter(
	snapshot: PortalSnapshot,
	authenticated: boolean,
	serviceSince: string | null
): BookChapter {
	let number = 0;
	const seasonal = snapshot.seasonContracts.filter(
		(contract) => !isSmissmasContract(contract)
	);
	const medals: BookItem[] = seasonal.map((contract) => {
		number += 1;
		const value = authenticated
			? Math.min(contract.progress, contract.goal)
			: 0;
		return {
			badge: contract.badge,
			detail: `Paid by the season contract "${contract.title}".`,
			how: `${objectiveLine(contract)} this season.`,
			id: `medal-${contract.id}`,
			kind: `${snapshot.season.label.split(" · ")[0]} medal`,
			label: contract.badge,
			number,
			owned: authenticated && contract.progress >= contract.goal,
			progress: { goal: contract.goal, value },
			points: COLLECTOR_POINTS.medal,
			progressText: progressLine(contract),
			sound: "item-medal",
			tone: "var(--q-unique)",
		};
	});
	// Smissmas contracts pay their medal and a Smissmas stamp: the stamps
	// get a set of their own while the season wears Smissmas.
	const smissmasStamps: BookItem[] = snapshot.seasonContracts
		.filter(isSmissmasContract)
		.map((contract) => {
			number += 1;
			return {
				detail: `Cancelled by the Smissmas contract "${contract.title}". Comes with the ${contract.badge} medal.`,
				how: `${objectiveLine(contract)} this Smissmas.`,
				id: `smissmas-stamp-${contract.id}`,
				kind: "Smissmas stamp",
				label: contract.badge,
				number,
				owned: authenticated && contract.progress >= contract.goal,
				points: COLLECTOR_POINTS.medal,
				progress: {
					goal: contract.goal,
					value: authenticated ? Math.min(contract.progress, contract.goal) : 0,
				},
				progressText: progressLine(contract),
				smissmas: SMISSMAS_EMBLEMS[contract.id] ?? "snowflake",
				sound: "item-medal",
				tone: "var(--q-unique)",
			};
		});
	const level = authenticated ? snapshot.progression.seasonLevel : 0;
	const grades: BookItem[] = GRADE_LEVELS.map((start) => {
		number += 1;
		const badge = getSeasonLevelBadge(start);
		return {
			detail: `The badge of season levels ${start} to ${start + 24}, as it looks at level ${start + 24}.`,
			how: `Reach season level ${start}.`,
			id: `grade-${start}`,
			image: gradeBadge(start),
			kind: "Season grade",
			label: badge.grade,
			number,
			owned: level >= start,
			points: COLLECTOR_POINTS.grade,
			progress: { goal: start, value: Math.min(level, start) },
			progressText: `Season level ${Math.min(level, start)} of ${start}`,
			sound: "item-medal",
			tone: "var(--q-unique)",
		};
	});
	const service = authenticated ? serviceRecord(serviceSince) : null;
	const served = service?.years ?? 0;
	const yearMounts = Array.from(
		{ length: Math.max(SERVICE_BADGE_YEARS.length, served) },
		(_, index) => index + 1
	);
	const years: BookItem[] = yearMounts.map((year) => {
		number += 1;
		const badge = serviceBadge(year);
		const owned = served >= year;
		const days = service?.days ?? 0;
		const goal = year * 365;
		let progressText = "Counts from the day you enlist";
		if (service) {
			progressText = owned
				? `Struck ${formatDate(anniversaryOf(service.since, year))}`
				: `${formatNumber(Math.min(days, goal))} of ${formatNumber(goal)} days`;
		}
		return {
			detail: `${year === 1 ? "A full year" : `${year} full years`} with Renown, counted from your first day. ${badge.laurel ? "Every fifth year adds a laurel." : `Struck in ${badge.metal === "australium" ? "Australium" : badge.metal}.`}`,
			how:
				service && !owned && served === year - 1
					? `Stay enlisted: ${formatNumber(service.daysToNext)} more ${service.daysToNext === 1 ? "day" : "days"}.`
					: `Be with Renown for ${year === 1 ? "a year" : `${year} years`}.`,
			id: `service-${year}`,
			kind: "Years of service",
			label: badge.name,
			number,
			owned,
			// Time served is not effort: no Collector points.
			points: 0,
			progress: { goal, value: Math.min(days, goal) },
			progressText,
			service: badge,
			sound: "item-medal",
			tone:
				badge.metal === "australium" ? "var(--q-unique)" : "var(--q-normal)",
		};
	});
	return {
		blurb:
			"Every season contract pays a medal, and every 25 season levels raise your grade. Every year with Renown strikes a service medal. Earn one and it is pinned here.",
		id: "medals",
		label: "Medals",
		sets: [
			{ id: "season-medals", items: medals, title: "Season medals" },
			...(smissmasStamps.length > 0
				? [
						{
							id: "smissmas-stamps",
							items: smissmasStamps,
							title: "Smissmas stamps",
						},
					]
				: []),
			{ id: "season-grades", items: grades, title: "Season grades" },
			{ id: "service-years", items: years, title: "Years of service" },
		],
	};
}
