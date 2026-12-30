// Birthdays: a merc's own day, and Team Fortress's.
//
// A merc may give Renown the month and day of their birthday. Never the year:
// Renown has no business knowing anyone's age. On their birthday week a gift
// crate waits for them, their friends can each send a slice of cake, and
// their card wears a party hat. On 24 August, the day the first Team Fortress
// came out in 1996, every server throws TF2's own birthday party
// (tf_birthday). The ages it states are in tf-birthday-ages.ts.
//
// Every gift is earned by being here, never sold, and nothing in it touches
// combat: XP, Australium bars, cosmetics and a title.
//
// This file imports only lib/ helpers and the release dates, so the server
// and the site use the same copy.

import type { CakeWrap } from "./birthday-wraps";
import { DAY_MS, MONTH_NAMES } from "./lib/calendar";
import {
	FIRST_TF_RELEASE,
	type TfBirthdayAges,
	tfBirthdayAges,
} from "./tf-birthday-ages";

export { MONTH_NAMES };

export interface Birthday {
	/** 1 to 31, checked against the month. */
	day: number;
	/** 1 to 12. */
	month: number;
}

/** Days in each month, with 29 for February: a leap-day birthday is allowed. */
const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

/** A birthday as it can be stored, or null when it is not a real date. */
export function cleanBirthday(value: unknown): Birthday | null {
	if (!(value && typeof value === "object")) {
		return null;
	}
	const { day, month } = value as Record<string, unknown>;
	if (!(Number.isInteger(month) && Number.isInteger(day))) {
		return null;
	}
	const m = month as number;
	const d = day as number;
	if (m < 1 || m > 12 || d < 1 || d > (MONTH_DAYS[m - 1] ?? 0)) {
		return null;
	}
	return { day: d, month: m };
}

/** "14 March". */
export function formatBirthday(birthday: Birthday): string {
	return `${birthday.day} ${MONTH_NAMES[birthday.month - 1]}`;
}

function isLeapYear(year: number): boolean {
	return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** The birthday in a given year, at 00:00 UTC. A 29 February birthday falls
 *  on 28 February in a year without one. */
export function birthdayIn(birthday: Birthday, year: number): Date {
	const day =
		birthday.month === 2 && birthday.day === 29 && !isLeapYear(year)
			? 28
			: birthday.day;
	return new Date(Date.UTC(year, birthday.month - 1, day));
}

// ---------- The birthday week ----------

/** The week opens the day before, in UTC, so it has started on the merc's
 *  own birthday wherever they live, and runs six days past it. */
export const BIRTHDAY_EARLY_DAYS = 1;
export const BIRTHDAY_WEEK_DAYS = 7;

/** A birthday can be changed again this long after it was last set, so a
 *  merc cannot move it around to collect a second crate. */
export const BIRTHDAY_CHANGE_DAYS = 365;

export interface BirthdayWeek {
	/** When the gift crate can no longer be opened, as an ISO date. */
	closesAt: string;
	/** The birthday itself, at 00:00 UTC, as an ISO date. */
	day: string;
	/** When the gift crate can be opened, as an ISO date. */
	opensAt: string;
	/** The year of this birthday: one crate per year. */
	year: number;
}

function weekOf(birthday: Birthday, year: number): BirthdayWeek {
	const day = birthdayIn(birthday, year);
	return {
		closesAt: new Date(
			day.getTime() + BIRTHDAY_WEEK_DAYS * DAY_MS
		).toISOString(),
		day: day.toISOString(),
		opensAt: new Date(
			day.getTime() - BIRTHDAY_EARLY_DAYS * DAY_MS
		).toISOString(),
		year,
	};
}

/** The birthday week on now, or else the next one. */
export function birthdayWeek(
	birthday: Birthday,
	now: Date = new Date()
): BirthdayWeek {
	const year = now.getUTCFullYear();
	// A late-December birthday's week can run into January.
	for (const candidate of [year - 1, year, year + 1]) {
		const week = weekOf(birthday, candidate);
		if (now.getTime() < Date.parse(week.closesAt)) {
			return week;
		}
	}
	return weekOf(birthday, year + 1);
}

/** Whether a birthday week is on now. */
export function isBirthdayWeek(
	birthday: Birthday | null | undefined,
	now: Date = new Date()
): boolean {
	if (!birthday) {
		return false;
	}
	const week = birthdayWeek(birthday, now);
	return now.getTime() >= Date.parse(week.opensAt);
}

/** Whole days until the birthday, 0 on the day and after it in its week. */
export function daysToBirthday(
	birthday: Birthday,
	now: Date = new Date()
): number {
	const week = birthdayWeek(birthday, now);
	return Math.max(
		0,
		Math.ceil((Date.parse(week.day) - now.getTime()) / DAY_MS)
	);
}

// ---------- The gift crate ----------

/** TF2's item qualities the gifts use: Unique for plain items, Unusual for
 *  the effect. */
export type BirthdayQuality = "unique" | "unusual" | "genuine";

export const BIRTHDAY_QUALITY_COLOURS: Readonly<
	Record<BirthdayQuality, string>
> = {
	genuine: "#4d7455",
	unique: "#ffd700",
	unusual: "#8650ac",
};

/** The kind of a gift, named as in the cosmetics catalog where it is one. */
export type BirthdayGiftKind =
	| "avatar_hat"
	| "bars"
	| "boost"
	| "name_colour"
	| "nameplate"
	| "profile_effect"
	| "sound"
	| "title"
	| "unusual";

export interface BirthdayGift {
	/** Catalog id where the gift is a cosmetic, so the locker can own it. */
	id: string;
	kind: BirthdayGiftKind;
	label: string;
	quality: BirthdayQuality;
	/** What it is or does, read as a line. */
	what: string;
}

/** How long the birthday XP boost lasts from the moment the crate opens. */
export const BIRTHDAY_BOOST_HOURS = 24;
/** The boost doubles XP from contracts and play. It never touches combat. */
export const BIRTHDAY_BOOST_MULTIPLIER = 2;
/** Australium bars in every crate. */
export const BIRTHDAY_BARS = 27;

/** In every crate, every year. */
export const BIRTHDAY_EVERY_YEAR: readonly BirthdayGift[] = [
	{
		id: "birthday-boost",
		kind: "boost",
		label: "Birthday Boost",
		quality: "unique",
		what: `Double XP for ${BIRTHDAY_BOOST_HOURS} hours from the moment you open the crate.`,
	},
	{
		// The id keeps its name from before bars: gifts are stored by id.
		id: "birthday-metal",
		kind: "bars",
		label: `${BIRTHDAY_BARS} Australium bars`,
		quality: "unique",
		what: "For the Mann Co. Catalog.",
	},
];

/** The keepsake of each birthday with Renown, first to fifth. From the
 *  sixth on, the crate holds the yearly gifts and a candle. */
export const BIRTHDAY_KEEPSAKES: readonly BirthdayGift[] = [
	{
		id: "hat-party-hat",
		kind: "avatar_hat",
		label: "Party Hat",
		quality: "unique",
		what: "A paper cone with a pom-pom, worn on your avatar.",
	},
	{
		id: "sound-birthday-horn",
		kind: "sound",
		label: "Noise Maker: Birthday",
		quality: "unique",
		what: "A party horn from your birthday crate. It makes no sound yet.",
	},
	{
		id: "effect-birthday-balloons",
		kind: "profile_effect",
		label: "Birthday Balloons",
		quality: "unique",
		what: "RED and BLU balloons float up your profile card.",
	},
	{
		id: "paint-frosting",
		kind: "name_colour",
		label: "Paint: Frosting",
		quality: "unique",
		what: "Your name in strawberry icing pink.",
	},
	{
		id: "unusual-confetti",
		kind: "unusual",
		label: "Unusual: Party Confetti",
		quality: "unusual",
		what: "TF2's birthday confetti bursting round your avatar.",
	},
];

/** Worn by everyone on their birthday week, owned or not. */
export const BIRTHDAY_WEEK_TITLE = "Birthday Merc";

/** The title for a fifth birthday with Renown, kept for good. */
export const BIRTHDAY_FIFTH_TITLE: BirthdayGift = {
	id: "title-party-animal",
	kind: "title",
	label: "Party Animal",
	quality: "unique",
	what: "A title under your name, for five birthdays with Renown.",
};

/** Everything in the crate of a merc's nth birthday with Renown, from 1. */
export function birthdayGifts(nth: number): readonly BirthdayGift[] {
	const count = Math.max(1, Math.floor(nth));
	const keepsake = BIRTHDAY_KEEPSAKES[count - 1];
	return [
		...(keepsake ? [keepsake] : []),
		...(count === 5 ? [BIRTHDAY_FIFTH_TITLE] : []),
		...BIRTHDAY_EVERY_YEAR,
	];
}

// ---------- Cake from friends ----------

/** A round cake: one slice from each friend, eight to a cake. */
export const CAKE_SLICES = 8;
/** XP for the birthday merc, per slice. */
export const CAKE_SLICE_XP = 100;
/** XP for the friend who sends it, once per birthday they give to. */
export const CAKE_GIVER_XP = 50;
/** Slices one merc can send in a day, so a cake stays a present. */
export const CAKE_GIVES_PER_DAY = 10;
/** More XP when all eight slices are in. */
export const CAKE_WHOLE_XP = 500;

/** A whole cake pays this nameplate the first time. */
export const CAKE_WHOLE_NAMEPLATE: BirthdayGift = {
	id: "nameplate-cake-day",
	kind: "nameplate",
	label: "Nameplate: Cake Day",
	quality: "unique",
	what: "Icing piped round your nameplate, for a whole cake from your friends.",
};

export interface CakeSlice {
	/** When it was sent, as an ISO date. */
	at: string;
	/** The sender's name as shown. */
	fromName: string;
	fromSteamId: string | null;
	/** When the birthday merc unwrapped it, as an ISO date, or null. */
	unwrappedAt: string | null;
	/** The gift wrap it came in, or null for a slice sent before gift wrap. */
	wrap: CakeWrap | null;
}

/** XP a birthday's cake has paid the merc. */
export function cakeXp(slices: number): number {
	const count = Math.min(Math.max(0, Math.floor(slices)), CAKE_SLICES);
	return count * CAKE_SLICE_XP + (count === CAKE_SLICES ? CAKE_WHOLE_XP : 0);
}

// ---------- What the API says ----------

/** `GET /api/renown/birthday`, for the signed-in merc. */
export interface BirthdayStatus {
	/** Null until the merc gives one. */
	birthday: Birthday | null;
	/** When the double XP ends, as an ISO date, or null. */
	boostUntil: string | null;
	/** This birthday's cake: up to eight slices. */
	cake: readonly CakeSlice[];
	/** Birthdays celebrated with Renown so far: crates opened. */
	celebrated: number;
	/** When the birthday can be changed again, as an ISO date, or null when
	 *  it can be changed now. */
	changeableAt: string | null;
	/** Steam friends who are mercs and have a birthday on file. Friends see
	 *  each other's birthday whether or not it is shown on the profile. */
	friends: readonly BirthdayFriend[];
	/** When this year's crate was opened, as an ISO date, or null. */
	openedAt: string | null;
	/** Whether the birthday shows on the public profile: the date, and a
	 *  balloon on the birthday week. Off, nothing about it is public, not
	 *  even the balloon, which would give the date away. */
	show: boolean;
}

export interface BirthdayFriend {
	avatar: string | null;
	birthday: Birthday;
	name: string;
	/** True when this merc already sent them a slice this birthday. */
	sliceSent: boolean;
	steamId: string;
}

/** What the gift crate is doing now. */
export type GiftState = "none" | "waiting" | "ready" | "opened";

export function giftState(
	status: Pick<BirthdayStatus, "birthday" | "openedAt">,
	now: Date = new Date()
): GiftState {
	if (!status.birthday) {
		return "none";
	}
	if (!isBirthdayWeek(status.birthday, now)) {
		return "waiting";
	}
	const week = birthdayWeek(status.birthday, now);
	return status.openedAt &&
		Date.parse(status.openedAt) >= Date.parse(week.opensAt)
		? "opened"
		: "ready";
}

// ---------- Team Fortress's birthday ----------

/** The party's day: 24 August, when the first Team Fortress came out. */
export const TF_BIRTHDAY: Birthday = {
	day: FIRST_TF_RELEASE.day,
	month: FIRST_TF_RELEASE.month,
};

/** The party runs from 23 to 25 August, UTC, so it is the 24th everywhere
 *  for some of it. Game servers set tf_birthday 1 for the whole party. */
export function tfBirthdayParty(now: Date = new Date()): {
	active: boolean;
	/** Both games' ages at this party, or the next one. */
	ages: TfBirthdayAges;
	endsAt: string;
	/** The party's last day, "25 August". */
	lastDay: string;
	startsAt: string;
	/** The year of this party, or the next one. */
	year: number;
} {
	// A broken clock (an invalid Date) counts as 1970, never a throw: this
	// renders on every page from the player's own clock.
	const time = Number.isFinite(now.getTime()) ? now.getTime() : 0;
	const year = new Date(time).getUTCFullYear();
	const span = (y: number) => {
		const day = birthdayIn(TF_BIRTHDAY, y).getTime();
		return { end: day + 2 * DAY_MS, start: day - DAY_MS };
	};
	let partyYear = year;
	if (time >= span(year).end) {
		partyYear = year + 1;
	}
	const { end, start } = span(partyYear);
	const last = new Date(end - DAY_MS);
	return {
		active: time >= start && time < end,
		ages: tfBirthdayAges(partyYear),
		endsAt: new Date(end).toISOString(),
		lastDay: `${last.getUTCDate()} ${MONTH_NAMES[last.getUTCMonth()]}`,
		startsAt: new Date(start).toISOString(),
		year: partyYear,
	};
}

/** What every merc who plays a mission at TF2's party gets, once a year. */
export const TF_BIRTHDAY_GIFTS: readonly BirthdayGift[] = [
	{
		id: "hat-party-hat",
		kind: "avatar_hat",
		label: "Party Hat",
		quality: "unique",
		what: "If you do not have one yet. Otherwise, 9 more Australium bars.",
	},
	{
		// The id keeps its name from before bars: gifts are stored by id.
		id: "tf-birthday-metal",
		kind: "bars",
		label: "9 Australium bars",
		quality: "unique",
		what: "Play one mission during the party.",
	},
];

// ---------- Admin settings ----------

/** The Admin page's birthday settings (config `birthdays`). */
export interface BirthdayConfig {
	/** Off: no birthday routes, crates, cake or boost. XP already earned
	 *  still counts. */
	enabled: boolean;
	/** Team Fortress's party: "auto" by the date (23 to 25 August, UTC),
	 *  "on" now, "off" never. */
	tfParty: "auto" | "off" | "on";
}

export const DEFAULT_BIRTHDAY_CONFIG: BirthdayConfig = {
	enabled: true,
	tfParty: "auto",
};

/** The settings in a config, with the defaults for anything missing. */
export function birthdayConfig(
	config: { birthdays?: Partial<BirthdayConfig> | null } | null | undefined
): BirthdayConfig {
	const value = config?.birthdays;
	return {
		enabled:
			typeof value?.enabled === "boolean"
				? value.enabled
				: DEFAULT_BIRTHDAY_CONFIG.enabled,
		tfParty:
			value?.tfParty === "on" || value?.tfParty === "off"
				? value.tfParty
				: "auto",
	};
}
