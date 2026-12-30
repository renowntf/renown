// The words of an account history: a line's amount and what it says, and
// the lines by day in the reader's zone.

import type { HistoryLine } from "@renown/game-data";

import { zoneDay } from "@/lib/time-zone/format";

const whole = new Intl.NumberFormat("en-US");

/** "1 bar", "2,400 XP". */
export function heldWords(
	count: number,
	kind: "bars" | "items" | "xp"
): string {
	const number = whole.format(count);
	if (kind === "xp") {
		return `${number} XP`;
	}
	return `${number} ${count === 1 ? kind.slice(0, -1) : kind}`;
}

/** "+120 XP", "−20 bars", "+1". An item's name says what it is. */
export function amountWords({ amount, kind }: HistoryLine): string {
	const sign = amount < 0 ? "\u2212" : "+";
	const size = Math.abs(amount);
	return `${sign}${
		kind === "xp" || kind === "bars"
			? heldWords(size, kind)
			: whole.format(size)
	}`;
}

/** What a line is about, and under it why and where from. */
export function lineWords({ kind, name, reason, source }: HistoryLine): {
	about: string;
	title: string;
} {
	if (kind === "xp" || kind === "bars") {
		return { about: reason === source ? "" : source, title: reason };
	}
	return {
		about: reason === source ? source : `${reason}, ${source}`,
		title: name,
	};
}

export interface HistoryDay {
	day: string;
	lines: HistoryLine[];
}

/** The lines under the day they are of, in the order they came. */
export function linesByDay(
	lines: readonly HistoryLine[],
	zone: string
): HistoryDay[] {
	const days: HistoryDay[] = [];
	for (const line of lines) {
		const day = zoneDay(line.at, zone);
		const last = days.at(-1);
		if (last?.day === day) {
			last.lines.push(line);
		} else {
			days.push({ day, lines: [line] });
		}
	}
	return days;
}
