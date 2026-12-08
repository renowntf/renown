// Team Fortress's birthday party is on 24 August, the day the first Team
// Fortress came out in 1996, which is what TF2's own tf_birthday marks. Most
// players count from Team Fortress 2, out on 10 October 2007, so every line
// that states an age names the game and works both ages out from these dates.

import { MONTH_NAMES } from "./lib/calendar";

/** A Team Fortress game's release date. */
export interface TfRelease {
	day: number;
	/** 1 to 12. */
	month: number;
	name: string;
	year: number;
}

/** The first Team Fortress (the Quake mod), out on 24 August 1996. */
export const FIRST_TF_RELEASE: TfRelease = {
	day: 24,
	month: 8,
	name: "the first Team Fortress",
	year: 1996,
};

/** Team Fortress 2, out on 10 October 2007. */
export const TF2_RELEASE: TfRelease = {
	day: 10,
	month: 10,
	name: "Team Fortress 2",
	year: 2007,
};

/** Both games' ages at one year's party on 24 August. A game that is not
 *  at least one year old on its date that year has no age (null). */
export interface TfBirthdayAges {
	firstTf: {
		/** Years since the first Team Fortress, on the party's day. */
		age: number | null;
		/** "24 August 1996". */
		date: string;
	};
	/** "31 years since the first Team Fortress, 24 August 1996. Team
	 *  Fortress 2 turns 20 on 10 October." Only what is true that year. */
	line: string;
	tf2: {
		/** The age Team Fortress 2 reaches in the party's calendar year. */
		age: number | null;
		/** "10 October". */
		birthday: string;
		/** "10 October 2007". */
		date: string;
		/** Whether 10 October is already past on the party's day. */
		reached: boolean;
	};
	year: number;
}

const dayMonth = (release: TfRelease) =>
	`${release.day} ${MONTH_NAMES[release.month - 1]}`;

const fullDate = (release: TfRelease) => `${dayMonth(release)} ${release.year}`;

/** Month and day as one comparable number: 24 August is 824. */
const dayOfYear = (release: TfRelease) => release.month * 100 + release.day;

/** Whole years since a release in `year`, or null below one (or for a year
 *  that is not a number, as from a broken clock). */
function ageIn(release: TfRelease, year: number): number | null {
	const age = Math.trunc(year) - release.year;
	return Number.isFinite(age) && age >= 1 ? age : null;
}

/** Both ages at the party in `partyYear`, and the line that states them.
 *  Never throws: it renders on every page from the player's own clock. */
export function tfBirthdayAges(partyYear: number): TfBirthdayAges {
	const reached = dayOfYear(FIRST_TF_RELEASE) >= dayOfYear(TF2_RELEASE);
	const firstTf = {
		age: ageIn(FIRST_TF_RELEASE, partyYear),
		date: fullDate(FIRST_TF_RELEASE),
	};
	const tf2 = {
		age: ageIn(TF2_RELEASE, partyYear),
		birthday: dayMonth(TF2_RELEASE),
		date: fullDate(TF2_RELEASE),
		reached,
	};
	const parts: string[] = [];
	if (firstTf.age === null) {
		parts.push(`The first Team Fortress came out on ${firstTf.date}.`);
	} else {
		const years = firstTf.age === 1 ? "1 year" : `${firstTf.age} years`;
		parts.push(`${years} since ${FIRST_TF_RELEASE.name}, ${firstTf.date}.`);
	}
	if (tf2.age !== null) {
		parts.push(
			`${TF2_RELEASE.name} ${reached ? "turned" : "turns"} ${tf2.age} on ${tf2.birthday}.`
		);
	}
	return { firstTf, line: parts.join(" "), tf2, year: partyYear };
}
