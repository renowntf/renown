// The Medals chapter: season medals, Smissmas stamps, season grades and the
// Years of service medals.

import type {
	PortalSnapshot,
	SeasonContractDefinition,
} from "@renown/game-data";
import {
	COLLECTOR_POINTS,
	getSeasonLevelBadge,
	isSmissmasContract,
	SEASON_CONTRACTS,
	SERVICE_BADGE_YEARS,
	SMISSMAS_CONTRACTS,
	SMISSMAS_EMBLEMS,
	serviceBadge,
	serviceRecord,
} from "@renown/game-data";

import { zoneDay } from "@/lib/time-zone/format";

import { gradeBadge } from "../badge-3d/badge-picture";
import { objectiveLine, progressLine } from "../playlist-data";
import type { BookChapter, BookItem, BookSet } from "./collector-book-types";
import { formatNumber } from "./shared";

const GRADE_LEVELS = [1, 26, 51, 76] as const;

/** The day a merc's Nth service year was struck: "3 Dec 2027". Service years
 * turn on the UTC day, so it is the same day for everyone. */
function anniversaryOf(since: string, year: number): string {
	const at = new Date(since);
	at.setUTCFullYear(at.getUTCFullYear() + year);
	return zoneDay(at, "UTC");
}

/** A season medal on its mount, for the season `kind` names. */
function seasonMedal(
	contract: SeasonContractDefinition,
	kind: string,
	number: number,
	owned: boolean,
	value: number
): BookItem {
	return {
		badge: contract.badge,
		detail: `Paid by the season contract "${contract.title}".`,
		how: `${objectiveLine(contract)} this season.`,
		id: `medal-${contract.id}`,
		kind,
		label: contract.badge,
		number,
		owned,
		progress: { goal: contract.goal, value },
		points: COLLECTOR_POINTS.medal,
		progressText: progressLine({ ...contract, progress: value }),
		sound: "item-medal",
		tone: "var(--q-unique)",
	};
}

/**
 * The medals a merc has that are not on this season's board, one set a
 * season, newest first. The API keeps them (`seasonMedals`).
 */
function earlierMedals(
	snapshot: PortalSnapshot,
	board: readonly SeasonContractDefinition[],
	firstNumber: number
): BookSet[] {
	const onBoard = new Set(board.map((contract) => contract.id));
	const known = new Map(
		[...SEASON_CONTRACTS, ...board].map((contract) => [contract.id, contract])
	);
	const seasons = new Map<number, SeasonContractDefinition[]>();
	for (const { contractId, season } of snapshot.seasonMedals ?? []) {
		const contract = known.get(contractId);
		const shown = season === snapshot.season.number && onBoard.has(contractId);
		if (contract && !shown) {
			seasons.set(season, [...(seasons.get(season) ?? []), contract]);
		}
	}
	let number = firstNumber;
	return [...seasons]
		.sort(([a], [b]) => b - a)
		.map(([season, contracts]) => ({
			id: `season-medals-${season}`,
			items: contracts.map((contract) => {
				number += 1;
				const kind = `Season ${season} medal`;
				return {
					...seasonMedal(contract, kind, number, true, contract.goal),
					how: `${objectiveLine(contract)} in Season ${season}.`,
					id: `medal-${contract.id}-season-${season}`,
				};
			}),
			title: `Season ${season} medals`,
		}));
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
	const held = authenticated ? snapshot.seasonMedals : undefined;
	const kind = `${snapshot.season.label.split(" · ")[0]} medal`;
	const medals: BookItem[] = seasonal.map((contract) => {
		number += 1;
		const { goal, id } = contract;
		const progress = authenticated ? Math.min(contract.progress, goal) : 0;
		const owned = held
			? held.some(
					(medal) =>
						medal.contractId === id && medal.season === snapshot.season.number
				)
			: authenticated && progress >= goal;
		// A full count without the medal is last season's: the merc has not
		// played since, and the next game starts it over.
		const value = progress >= goal ? 0 : progress;
		return seasonMedal(contract, kind, number, owned, owned ? goal : value);
	});
	// Smissmas contracts pay their medal and a Smissmas stamp. The stamps get
	// a set of their own: every one while the season wears Smissmas, and after
	// it the ones the merc has (`smissmasStamps`, kept by the API).
	const kept = new Set(authenticated ? snapshot.smissmasStamps : []);
	const holiday = snapshot.seasonContracts.filter(isSmissmasContract);
	const onBoard = new Set(holiday.map((contract) => contract.id));
	const earlier = SMISSMAS_CONTRACTS.filter(
		(contract) => kept.has(contract.id) && !onBoard.has(contract.id)
	);
	const smissmasStamps: BookItem[] = [...holiday, ...earlier].map(
		(contract) => {
			number += 1;
			const has = kept.has(contract.id);
			const progress = has ? contract.goal : contract.progress;
			return {
				detail: `Cancelled by the Smissmas contract "${contract.title}". Comes with the ${contract.badge} medal.`,
				how: `${objectiveLine(contract)} this Smissmas.`,
				id: `smissmas-stamp-${contract.id}`,
				kind: "Smissmas stamp",
				label: contract.badge,
				number,
				owned: authenticated && progress >= contract.goal,
				points: COLLECTOR_POINTS.medal,
				progress: {
					goal: contract.goal,
					value: authenticated ? Math.min(progress, contract.goal) : 0,
				},
				progressText: progressLine({ ...contract, progress }),
				smissmas: SMISSMAS_EMBLEMS[contract.id] ?? "snowflake",
				sound: "item-medal",
				tone: "var(--q-unique)",
			};
		}
	);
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
				? `Struck ${anniversaryOf(service.since, year)}`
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
			...(authenticated ? earlierMedals(snapshot, seasonal, number) : []),
		],
	};
}
