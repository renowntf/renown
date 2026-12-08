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

/** Both games' ages at one year's party on 24 August. */
export interface TfBirthdayAges {
	firstTf: {
		/** Years since the first Team Fortress, on the party's day. */
		age: number;
		/** "24 August 1996". */
		date: string;
	};
	/** "31 years since the first Team Fortress, 24 August 1996. Team
	 *  Fortress 2 turns 20 on 10 October." */
	line: string;
	tf2: {
		/** The age Team Fortress 2 reaches in the party's calendar year. */
		age: number;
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

/** Both ages at the party in `partyYear`, and the line that states them.
 *  Team Fortress 2 must be at least one year old that year. */
export function tfBirthdayAges(partyYear: number): TfBirthdayAges {
	if (!Number.isInteger(partyYear) || partyYear <= TF2_RELEASE.year) {
		throw new RangeError(`No Team Fortress party year ${partyYear}`);
	}
	const firstAge = partyYear - FIRST_TF_RELEASE.year;
	const tf2Age = partyYear - TF2_RELEASE.year;
	const reached = dayOfYear(FIRST_TF_RELEASE) >= dayOfYear(TF2_RELEASE);
	const firstTf = { age: firstAge, date: fullDate(FIRST_TF_RELEASE) };
	const tf2 = {
		age: tf2Age,
		birthday: dayMonth(TF2_RELEASE),
		date: fullDate(TF2_RELEASE),
		reached,
	};
	const line = `${firstAge} years since ${FIRST_TF_RELEASE.name}, ${firstTf.date}. ${TF2_RELEASE.name} ${reached ? "turned" : "turns"} ${tf2Age} on ${tf2.birthday}.`;
	return { firstTf, line, tf2, year: partyYear };
}
