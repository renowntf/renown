// Daily duty: the Mann Co. punch card, in the live game. A merc reports for
// duty once a day, by punching in on the site or by clearing a wave on any
// Renown server that day, and the card fills up over a 30-day tour. Streak
// days pay more, and a Late Slip saves a streak when life gets in the way.
//
// The waitlist drive (recruitment.ts) uses the same card before opening day;
// after opening day this is the card. Every reward is earned, never sold, and
// none touches combat: XP, Australium bars, a double-XP boost, a title, a
// nameplate.
//
// This file imports nothing, so the server and the site use the same copy.

/** Days on one card. Past day 30 a new card starts and the streak carries on. */
export const DUTY_CARD_DAYS = 30;

/** Every punch, every day. */
export const DUTY_PUNCH_XP = 100;
/** And one Australium bar for the Mann Co. Catalog. */
export const DUTY_PUNCH_BARS = 1;

/** A day runs midnight to midnight UTC, the same for every merc, so a
 *  squad's cards turn over together. */
export const DUTY_DAY_MS = 86_400_000;

export type DutyRewardKind =
	| "banner"
	| "bars"
	| "boost"
	| "reroll"
	| "slip"
	| "title"
	| "xp";

export interface DutyStreakReward {
	/** The day of the streak that pays it, on every card. */
	day: number;
	kind: DutyRewardKind;
	/** Short enough to print under a star on the card. */
	mark: string;
	/** The ticket's name, on the Contracts list. */
	name: string;
	/** The whole reward, read as a line. */
	reward: string;
	/** What it is good for, read as a line. */
	what: string;
	/** XP on top of the day's punch, if any. */
	xp: number;
}

/** Star punches. They pay on every card, not only the first, so a merc on
 *  their fourth month still has a reason to keep the streak. Every one is
 *  useful outside a fight and none touches combat: they save time, save a
 *  streak, speed up the season level, or help the whole squad earn. */
export const DUTY_STREAK_REWARDS: readonly DutyStreakReward[] = [
	{
		day: 3,
		kind: "bars",
		mark: "3 bars",
		name: "Three days in",
		reward: "3 Australium bars",
		what: "Three bars to spend in the Mann Co. Catalog.",
		xp: 0,
	},
	{
		day: 5,
		kind: "reroll",
		mark: "Reroll",
		name: "Paperwork shuffle",
		reward: "A Contract Reroll",
		what: "Swap one daily or weekly contract you do not fancy for a new one.",
		xp: 0,
	},
	{
		day: 7,
		kind: "boost",
		mark: "2x XP",
		name: "A full week",
		reward: "Double XP for 24 hours, from your next mission",
		what: "Every contract, wave and mission pays double while it runs.",
		xp: 0,
	},
	{
		day: 10,
		kind: "slip",
		mark: "Late Slip",
		name: "Ten-day man",
		reward: "A Late Slip",
		what: "Saves your streak on a day you cannot make it.",
		xp: 0,
	},
	{
		day: 14,
		kind: "banner",
		mark: "+1,000 XP",
		name: "Two weeks straight",
		reward: "+1,000 XP and a Squad Banner",
		what: "Plant it on Contracts before a mission and everybody in that mission earns +10% XP.",
		xp: 1000,
	},
	{
		day: 21,
		kind: "bars",
		mark: "18 bars",
		name: "Three weeks straight",
		reward: "18 Australium bars",
		what: "Enough for a paint can or a hat from the Catalog.",
		xp: 0,
	},
	{
		day: 30,
		kind: "title",
		mark: "Never Late",
		name: "Tour of duty",
		reward:
			"Double XP for 48 hours, the title Never Late, and the Time Card nameplate the first time",
		what: "A full card. The title and nameplate are yours for good.",
		xp: 0,
	},
];

/** A Late Slip covers one missed day so the streak survives. The API spends
 *  one by itself on the first missed day. A merc can hold this many. */
export const DUTY_MAX_SLIPS = 2;

/** Double XP from the 7-day star lasts this long once it starts. */
export const DUTY_BOOST_HOURS = 24;
/** And from the 30-day star, this long. */
export const DUTY_CARD_BOOST_HOURS = 48;
/** Contract Rerolls a merc can hold. */
export const DUTY_MAX_REROLLS = 3;
/** Squad Banners a merc can hold. */
export const DUTY_MAX_BANNERS = 3;
/** A planted Squad Banner adds this much XP for everybody in the mission. */
export const DUTY_BANNER_XP_PERCENT = 10;

/** `GET /api/renown/daily-duty`, for the signed-in merc. */
export interface DailyDuty {
	/** The longest streak ever. */
	best: number;
	/** When the 7-day double XP ends, as an ISO date, or null. */
	boostUntil: string | null;
	/** Contract Rerolls held, 0 to DUTY_MAX_REROLLS. */
	rerolls: number;
	/** Squad Banners held, 0 to DUTY_MAX_BANNERS. Older APIs leave it out. */
	banners?: number;
	/** True while a planted banner waits for the merc's next mission
	 *  (POST /api/renown/daily-duty/banner). */
	bannerPlanted?: boolean;
	/** Late Slips held, 0 to DUTY_MAX_SLIPS. */
	slips: number;
	/** Days in a row, up to today or yesterday. */
	streak: number;
	/** True when today is punched. */
	today: boolean;
	/** Days punched in all. */
	total: number;
	/** How today was punched, when it was. "game": a wave cleared in game. */
	todayBy: "game" | "site" | null;
}

/** The next star punch after a streak, wrapping onto the next card. */
export function nextDutyReward(
	streak: number
): { daysLeft: number; reward: DutyStreakReward } | null {
	const onCard = streak % DUTY_CARD_DAYS;
	const reward =
		DUTY_STREAK_REWARDS.find((entry) => entry.day > onCard) ??
		DUTY_STREAK_REWARDS[0];
	if (!reward) {
		return null;
	}
	const daysLeft =
		reward.day > onCard
			? reward.day - onCard
			: DUTY_CARD_DAYS - onCard + reward.day;
	return { daysLeft, reward };
}

/** What a streak day prints on the card: day of the card to its mark. */
export function dutyMarks(): Record<number, string> {
	return Object.fromEntries(
		DUTY_STREAK_REWARDS.map((entry) => [entry.day, entry.mark])
	);
}

/** XP a single punch pays on a given day of the streak, from 1. */
export function dutyPunchXp(streakDay: number): number {
	const onCard =
		((Math.max(1, Math.floor(streakDay)) - 1) % DUTY_CARD_DAYS) + 1;
	const star = DUTY_STREAK_REWARDS.find((entry) => entry.day === onCard);
	return DUTY_PUNCH_XP + (star?.xp ?? 0);
}

/**
 * The streak after a day with no punch, given the Late Slips held: a slip is
 * spent to keep it, otherwise it starts over. Returns the new streak and the
 * slips left. The API runs this once per missed day.
 */
export function afterMissedDay(
	streak: number,
	slips: number
): { slips: number; streak: number } {
	if (slips > 0 && streak > 0) {
		return { slips: slips - 1, streak };
	}
	return { slips, streak: 0 };
}

/** The UTC day number of a moment, for comparing days. */
export function dutyDay(at: Date | number): number {
	return Math.floor(new Date(at).getTime() / DUTY_DAY_MS);
}
