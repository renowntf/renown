// The daily duty's lines, worked from the game-data rules the API pays by
// (tunables-duty.ts), never from numbers of their own: a day's bars are
// dutyDayBarsWith's total, the punch's bar and a bar star's together, so day
// 3 reads 4 bars because the API credits 4.

import type {
	DailyDuty,
	TunableOverrides,
	TunableValues,
} from "@renown/game-data";
import {
	DEFAULT_TUNABLES,
	dutyDayBarsWith,
	dutyPunchXpWith,
	dutyStarWith,
	effectiveTunables,
	formatBars,
	nextDutyRewardWith,
} from "@renown/game-data";

import { isRecord } from "@/lib/api-read";

/** The values in force out of GET /api/renown/tunables (`{ tunables }`, the
 *  public sections over the defaults); the defaults when it has none. */
export function parseTunablesAnswer(value: unknown): TunableValues {
	if (!(isRecord(value) && isRecord(value.tunables))) {
		return DEFAULT_TUNABLES;
	}
	return effectiveTunables({ tunables: value.tunables as TunableOverrides });
}

function xpText(xp: number): string {
	return `+${xp.toLocaleString("en-US")} XP`;
}

/** The card's line about the next star: "Today's punch: 4 Australium bars". */
export function dutyNextLine(duty: DailyDuty, values: TunableValues): string {
	const next = nextDutyRewardWith(duty.streak, values);
	if (!next) {
		return "";
	}
	// daysLeft counts punches still to make, today's included when it is open.
	if (next.daysLeft === 1) {
		return duty.today
			? `Tomorrow: ${next.reward.reward}`
			: `Today's punch: ${next.reward.reward}`;
	}
	return `${next.daysLeft} more: ${next.reward.reward}`;
}

/** What a punch on streak day `day` pays, as one line: "+100 XP · 4
 *  Australium bars", with a star that pays something besides XP and bars
 *  after it. */
export function dutyDayPay(day: number, values: TunableValues): string {
	const parts = [xpText(dutyPunchXpWith(day, values))];
	const bars = dutyDayBarsWith(day, values).total;
	if (bars > 0) {
		parts.push(formatBars(bars));
	}
	const star = dutyStarWith(day, values);
	if (star?.kind === "banner") {
		parts.push("a Squad Banner");
	} else if (star && star.kind !== "bars") {
		parts.push(star.reward);
	}
	return parts.join(" · ");
}

/** The toast after a punch on streak day `day`. */
export function dutyPunchedLine(day: number, values: TunableValues): string {
	const xp = xpText(dutyPunchXpWith(day, values));
	const bars = dutyDayBarsWith(day, values).total;
	return bars > 0
		? `Punched in. ${xp} and ${formatBars(bars)}`
		: `Punched in. ${xp}`;
}

/** Under the card: what any day pays before its star. */
export function dutyHowLine(values: TunableValues): string {
	const bars = dutyDayBarsWith(1, values).daily;
	const pay =
		bars > 0
			? `${xpText(values.dailyDuty.punchXp)} and ${formatBars(bars)}`
			: xpText(values.dailyDuty.punchXp);
	return `Punch in here, or clear one wave on any Renown server and the day punches itself. Every day pays ${pay}, and a star day pays its reward on top. Miss a day and a Late Slip keeps your streak; with none, it starts over.`;
}
