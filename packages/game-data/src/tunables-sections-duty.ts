// The daily duty and recruitment sections of the admin tunables: the punch
// card, its streak rewards, recruitment and service badges. Each default is
// the constant the rules already use. Listed in order in tunables-sections.ts.

import {
	DUTY_BANNER_XP_PERCENT,
	DUTY_BOOST_HOURS,
	DUTY_CARD_BOOST_HOURS,
	DUTY_CARD_DAYS,
	DUTY_MAX_BANNERS,
	DUTY_MAX_REROLLS,
	DUTY_MAX_SLIPS,
	DUTY_PUNCH_BARS,
	DUTY_PUNCH_XP,
	DUTY_STREAK_REWARDS,
	type DutyRewardKind,
} from "./daily-duty";
import { HONOR_RULES } from "./honors";
import { bool, idMap, int, ints, XP_MAX, xp } from "./lib/tunable-fields";
import {
	CHECK_IN_STREAKS,
	CHECK_IN_XP,
	RECRUIT_ORDERS,
	REFERRAL_STEAM_XP,
	REFERRAL_XP,
	REFERRAL_XP_CAP,
} from "./recruitment";
import type { TunableSection } from "./tunables-fields";

/** The most Contract Rerolls Admin can let a merc hold. */
export const DUTY_REROLLS_CEILING = 20;

/** Years of Service (service-years.ts in the API's worktree):
 * SERVICE_BADGE_XP and SERVICE_BADGE_MAX_YEARS. */
const SERVICE_BADGE_XP_DEFAULT = 500;
const SERVICE_BADGE_MAX_YEARS_DEFAULT = 25;

/** The star days of the punch card, by the reward they pay. */
function starDay(kind: DutyRewardKind, nth = 0): number {
	return (
		DUTY_STREAK_REWARDS.filter((entry) => entry.kind === kind)[nth]?.day ?? 0
	);
}

const BANNER_STAR_XP =
	DUTY_STREAK_REWARDS.find((entry) => entry.kind === "banner")?.xp ?? 0;

const RECRUIT_ORDER_IDS: readonly string[] = RECRUIT_ORDERS.map(
	(order) => order.id
);

export const DAILY_DUTY_SECTION: TunableSection = {
	fields: [
		xp("punchXp", "XP per punch", DUTY_PUNCH_XP),
		int("punchBars", "Australium bars per punch", DUTY_PUNCH_BARS, 0, 100, {
			unit: "bars",
		}),
		int("cardDays", "Days on one card", DUTY_CARD_DAYS, 7, 90, {
			help: "The last day of the card pays the Tour of duty star.",
			unit: "days",
		}),
		int("maxSlips", "Late Slips a merc can hold", DUTY_MAX_SLIPS, 0, 10),
		int(
			"maxRerolls",
			"Contract Rerolls a merc can hold",
			DUTY_MAX_REROLLS,
			0,
			DUTY_REROLLS_CEILING
		),
		int("maxBanners", "Squad Banners a merc can hold", DUTY_MAX_BANNERS, 0, 20),
		int(
			"boostHours",
			"Double XP hours from the full-week star",
			DUTY_BOOST_HOURS,
			1,
			96,
			{
				unit: "hours",
			}
		),
		int(
			"cardBoostHours",
			"Double XP hours from the full-card star",
			DUTY_CARD_BOOST_HOURS,
			1,
			96,
			{
				unit: "hours",
			}
		),
		int(
			"bannerXpPercent",
			"Extra XP a planted Squad Banner gives",
			DUTY_BANNER_XP_PERCENT,
			0,
			100,
			{
				help: "Paid by the game server, for everybody in the mission.",
				unit: "%",
			}
		),
	],
	group: "duty",
	id: "dailyDuty",
	label: "Daily duty punch card",
	plugin: true,
	public: true,
};

export const STREAK_REWARDS_SECTION: TunableSection = {
	fields: [
		int(
			"barsDay",
			"Day of the 3 Australium bars star",
			starDay("bars", 0),
			1,
			90
		),
		int(
			"rerollDay",
			"Day of the Contract Reroll star",
			starDay("reroll"),
			1,
			90
		),
		int("boostDay", "Day of the double XP star", starDay("boost"), 1, 90),
		int("slipDay", "Day of the Late Slip star", starDay("slip"), 1, 90),
		int("bannerDay", "Day of the Squad Banner star", starDay("banner"), 1, 90),
		xp("bannerXp", "XP on top on the Squad Banner day", BANNER_STAR_XP),
		int(
			"bigBarsDay",
			"Day of the 18 Australium bars star",
			starDay("bars", 1),
			1,
			90
		),
	],
	group: "duty",
	id: "streakRewards",
	label: "Streak rewards",
	plugin: false,
	public: true,
};

export const RECRUITMENT_SECTION: TunableSection = {
	fields: [
		xp("checkInXp", "XP per daily report", CHECK_IN_XP),
		ints(
			"streakDays",
			"Streak days that pay",
			CHECK_IN_STREAKS.map((entry) => entry.days),
			1,
			365,
			{
				unit: "days",
			}
		),
		ints(
			"streakXp",
			"XP for each of those streaks",
			CHECK_IN_STREAKS.map((entry) => entry.xp),
			0,
			XP_MAX,
			{
				unit: "xp",
			}
		),
		xp("referralXp", "XP per friend who enlists", REFERRAL_XP),
		xp(
			"referralSteamXp",
			"More XP per friend who links Steam",
			REFERRAL_STEAM_XP
		),
		int("referralXpCap", "Friends that pay XP", REFERRAL_XP_CAP, 0, 1000),
		idMap({
			default: Object.fromEntries(
				RECRUIT_ORDERS.map((order) => [order.id, order.xp])
			),
			help: "XP per one-time order on the waitlist.",
			item: "int",
			key: "orderXp",
			keys: RECRUIT_ORDER_IDS,
			label: "Order XP",
			max: XP_MAX,
			min: 0,
		}),
		bool(
			"earlyRewards",
			"Early rewards (badges, titles, medals for the waitlist)",
			true
		),
	],
	group: "recruitment",
	id: "recruitment",
	label: "Recruitment and early rewards",
	plugin: false,
	public: true,
};

export const SERVICE_BADGES_SECTION: TunableSection = {
	fields: [
		xp("xp", "XP per service badge", SERVICE_BADGE_XP_DEFAULT),
		int(
			"maxYears",
			"Most years a badge counts",
			SERVICE_BADGE_MAX_YEARS_DEFAULT,
			1,
			25,
			{
				unit: "years",
			}
		),
	],
	group: "recruitment",
	id: "serviceBadges",
	label: "Service badges",
	plugin: false,
	public: true,
};

export const HONORS_SECTION: TunableSection = {
	fields: [
		bool("enabled", "Daily honours and Warlords", HONOR_RULES.enabled),
		int(
			"xpPercent",
			"Extra XP for a daily honour",
			HONOR_RULES.xpPercent,
			0,
			25,
			{ unit: "%" }
		),
		int(
			"warlordXpPercent",
			"Extra XP for a Warlord",
			HONOR_RULES.warlordXpPercent,
			0,
			25,
			{ unit: "%" }
		),
		int(
			"xpCapPercent",
			"Most extra XP one merc gets",
			HONOR_RULES.xpCapPercent,
			0,
			50,
			{ unit: "%" }
		),
		int(
			"minMercs",
			"Fewest mercs in a day for a title",
			HONOR_RULES.minMercs,
			1,
			100,
			{ help: "Counted per region for a Warlord." }
		),
		int(
			"warlordKeepDays",
			"Days a Warlord stays unbeaten",
			HONOR_RULES.warlordKeepDays,
			0,
			60,
			{ unit: "days" }
		),
	],
	group: "duty",
	id: "honors",
	label: "Daily honours",
	plugin: false,
	public: true,
};
