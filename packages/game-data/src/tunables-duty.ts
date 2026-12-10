// Daily duty and recruitment rules with the admin tunables in force: the
// punch card's stars and XP, and the waitlist's streaks and orders.

import { DUTY_STREAK_REWARDS, type DutyStreakReward } from "./daily-duty";
import {
	CHECK_IN_STREAKS,
	RECRUIT_ORDERS,
	type RecruitDrive,
	type StreakReward,
} from "./recruitment";
import type { TunableValues } from "./tunables-fields";
import { DEFAULT_TUNABLES } from "./tunables-sections";

/** The punch card's star rewards, on the days and with the XP in force. */
export function dutyStreakRewardsWith(
	values: TunableValues = DEFAULT_TUNABLES
): DutyStreakReward[] {
	const days = values.streakRewards;
	let barStars = 0;
	return DUTY_STREAK_REWARDS.map((reward) => {
		switch (reward.kind) {
			case "bars": {
				barStars += 1;
				return {
					...reward,
					day: barStars === 1 ? days.barsDay : days.bigBarsDay,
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
