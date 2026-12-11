// Daily duty and recruitment rules with the admin tunables in force: the
// punch card's stars, XP and Australium bars, and the waitlist's streaks and
// orders. The API pays from these and the site prints them, so the card never
// says less (or more) than a punch credits.

import { formatBars } from "./cosmetics/bars";
import { DUTY_STREAK_REWARDS, type DutyStreakReward } from "./daily-duty";
import {
	CHECK_IN_STREAKS,
	RECRUIT_ORDERS,
	type RecruitDrive,
	type StreakReward,
} from "./recruitment";
import type { TunableValues } from "./tunables-fields";
import { DEFAULT_TUNABLES } from "./tunables-sections";

/** Australium bars a punch pays every day, star or not. */
function punchBarsOf(values: TunableValues): number {
	return Math.max(0, Math.floor(values.dailyDuty.punchBars));
}

/** The punch card's star rewards, on the days and with the XP in force. A
 *  bar star's mark and reward name the whole day: the day's punch bars and
 *  the star's own, as the API pays them (dutyDayBarsWith). */
export function dutyStreakRewardsWith(
	values: TunableValues = DEFAULT_TUNABLES
): DutyStreakReward[] {
	const days = values.streakRewards;
	const punchBars = punchBarsOf(values);
	let barStars = 0;
	return DUTY_STREAK_REWARDS.map((reward) => {
		switch (reward.kind) {
			case "bars": {
				barStars += 1;
				const total = punchBars + reward.bars;
				return {
					...reward,
					day: barStars === 1 ? days.barsDay : days.bigBarsDay,
					mark: `${total} bars`,
					reward: formatBars(total),
				};
			}
			case "reroll":
				return { ...reward, day: days.rerollDay };
			case "boost":
				return { ...reward, day: days.boostDay };
			case "slip":
				return { ...reward, day: days.slipDay };
			case "banner":
				return {
					...reward,
					day: days.bannerDay,
					mark:
						days.bannerXp > 0
							? `+${days.bannerXp.toLocaleString("en-US")} XP`
							: "Banner",
					reward:
						days.bannerXp > 0
							? `+${days.bannerXp.toLocaleString("en-US")} XP and a Squad Banner`
							: "A Squad Banner",
					xp: days.bannerXp,
				};
			case "title":
				return { ...reward, day: values.dailyDuty.cardDays };
			default:
				return reward;
		}
	}).sort((a, b) => a.day - b.day);
}

/** The star reward a streak day pays, on every card. */
export function dutyStarWith(
	streakDay: number,
	values: TunableValues = DEFAULT_TUNABLES
): DutyStreakReward | null {
	const cardDays = values.dailyDuty.cardDays;
	const onCard = ((Math.max(1, Math.floor(streakDay)) - 1) % cardDays) + 1;
	return (
		dutyStreakRewardsWith(values).find((entry) => entry.day === onCard) ?? null
	);
}

/** XP one punch pays on a streak day: the punch and its star's XP. */
export function dutyPunchXpWith(
	streakDay: number,
	values: TunableValues = DEFAULT_TUNABLES
): number {
	return values.dailyDuty.punchXp + (dutyStarWith(streakDay, values)?.xp ?? 0);
}

/** The Australium bars one punch pays on a streak day. */
export interface DutyDayBars {
	/** The bars every punch pays (dailyDuty.punchBars). */
	daily: number;
	/** The bars a bar star adds on its day; 0 on other days. */
	star: number;
	/** What the merc gets that day: daily + star. */
	total: number;
}

/**
 * The bars one punch pays on a streak day, from 1, on every card. The one
 * source for daily duty bars: the API credits `daily` and `star`
 * (daily-duty-punch.ts) and the site prints `total`.
 */
export function dutyDayBarsWith(
	streakDay: number,
	values: TunableValues = DEFAULT_TUNABLES
): DutyDayBars {
	const daily = punchBarsOf(values);
	const star = Math.max(0, dutyStarWith(streakDay, values)?.bars ?? 0);
	return { daily, star, total: daily + star };
}

/** The next star punch after a streak, wrapping onto the next card. */
export function nextDutyRewardWith(
	streak: number,
	values: TunableValues = DEFAULT_TUNABLES
): { daysLeft: number; reward: DutyStreakReward } | null {
	const cardDays = values.dailyDuty.cardDays;
	// A star set past the card's last day never pays, so it is never next.
	const rewards = dutyStreakRewardsWith(values).filter(
		(entry) => entry.day <= cardDays
	);
	const onCard = Math.max(0, Math.floor(streak)) % cardDays;
	const reward = rewards.find((entry) => entry.day > onCard) ?? rewards[0];
	if (!reward) {
		return null;
	}
	const daysLeft =
		reward.day > onCard ? reward.day - onCard : cardDays - onCard + reward.day;
	return { daysLeft, reward };
}

/** What a star day prints on the card: day of the card to its mark. */
export function dutyMarksWith(
	values: TunableValues = DEFAULT_TUNABLES
): Record<number, string> {
	return Object.fromEntries(
		dutyStreakRewardsWith(values).map((entry) => [entry.day, entry.mark])
	);
}

/** The waitlist streak rewards in force. */
export function checkInStreaksWith(
	values: TunableValues = DEFAULT_TUNABLES
): StreakReward[] {
	const tuning = values.recruitment;
	return CHECK_IN_STREAKS.map((entry, index) => ({
		...entry,
		days: tuning.streakDays[index] ?? entry.days,
		xp: tuning.streakXp[index] ?? entry.xp,
	}));
}

/** recruitXp, with the XP in force. */
export function recruitXpWith(
	drive: RecruitDrive,
	values: TunableValues = DEFAULT_TUNABLES
): number {
	const tuning = values.recruitment;
	const orders = RECRUIT_ORDERS.filter((order) =>
		drive.done.includes(order.id)
	).reduce((sum, order) => sum + (tuning.orderXp[order.id] ?? order.xp), 0);
	const daily = drive.checkIns.total * tuning.checkInXp;
	const best = Math.max(drive.checkIns.best, drive.checkIns.streak);
	const streaks = checkInStreaksWith(values)
		.filter((entry) => best >= entry.days)
		.reduce((sum, entry) => sum + entry.xp, 0);
	const friends = Math.min(drive.referrals.enlisted, tuning.referralXpCap);
	const steam = Math.min(drive.referrals.steam, tuning.referralXpCap);
	return (
		orders +
		daily +
		streaks +
		friends * tuning.referralXp +
		steam * tuning.referralSteamXp
	);
}
