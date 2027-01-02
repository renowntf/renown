// The words of a date field (date-field.tsx). Its value is a wall clock's
// time, "2026-12-25" or "2026-12-25T09:00", as the browser's own date fields
// hold it. People read and type "25 Dec 2026, 09:00".

const MONTHS = [
	"january",
	"february",
	"march",
	"april",
	"may",
	"june",
	"july",
	"august",
	"september",
	"october",
	"november",
	"december",
];

const VALUE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?$/;
const ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
const DAY_FIRST = /^(\d{1,2})\s+([a-z]{3,9})\.?,?\s+(\d{4})$/i;
const MONTH_FIRST = /^([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/i;
const CLOCK = /^(\d{1,2}):(\d{2})(?:\s*([ap])m)?$/i;
/** A date with a time behind it. */
const WITH_CLOCK = /^(.*\d)(?:T|[\s,]+)(\d{1,2}:\d{2}(?:\s*[ap]m)?)$/i;

const two = (part: number) => String(part).padStart(2, "0");

/** "2026-12-25", or null for a day the calendar does not have. */
function dayOf(year: number, month: number, day: number): string | null {
	const at = new Date(Date.UTC(year, month - 1, day));
	const real =
		at.getUTCFullYear() === year &&
		at.getUTCMonth() === month - 1 &&
		at.getUTCDate() === day;
	return real ? `${year}-${two(month)}-${two(day)}` : null;
}

/** 12 for "Dec" and "December"; 0 for a word that is no month. */
function monthOf(word = ""): number {
	return MONTHS.findIndex((month) => month.startsWith(word.toLowerCase())) + 1;
}

function readDay(text: string): string | null {
	const iso = ISO.exec(text);
	if (iso) {
		return dayOf(Number(iso[1]), Number(iso[2]), Number(iso[3]));
	}
	const dayFirst = DAY_FIRST.exec(text);
	if (dayFirst) {
		const [, day, month, year] = dayFirst;
		return dayOf(Number(year), monthOf(month), Number(day));
	}
	const monthFirst = MONTH_FIRST.exec(text);
	if (monthFirst) {
		const [, month, day, year] = monthFirst;
		return dayOf(Number(year), monthOf(month), Number(day));
	}
	return null;
}

/** "9:00", "09:00" and "9:00 am" as "09:00"; null for what is no time. */
export function readClock(text: string): string | null {
	const found = CLOCK.exec(text.trim());
	if (!found) {
		return null;
	}
	const [, hours, minutes, half] = found;
	let hour = Number(hours);
	if (half) {
		if (hour < 1 || hour > 12) {
			return null;
		}
		hour = (hour % 12) + (half.toLowerCase() === "p" ? 12 : 0);
	}
	return hour < 24 && Number(minutes) < 60 ? `${two(hour)}:${minutes}` : null;
}

/** The day of a value, "2026-12-25", or nothing. */
export const dayPart = (value: string) => value.slice(0, 10);
/** The time of a value, "09:00", or nothing. */
export const clockPart = (value: string) => value.slice(11);

/** A day as the field's value. With a time it keeps the one the field had,
 * or starts at midnight. */
export function withDay(day: string, value: string, time: boolean): string {
	return time ? `${day}T${clockPart(value) || "00:00"}` : day;
}

/** What somebody typed as the field's value; null when it is no date. */
export function readDate(
	text: string,
	{ time, value }: { time: boolean; value: string }
): string | null {
	const typed = text.trim();
	const parts = time ? WITH_CLOCK.exec(typed) : null;
	const day = readDay(parts?.[1] ?? typed);
	if (!(day && parts)) {
		return day && withDay(day, value, time);
	}
	const clock = readClock(parts[2] ?? "");
	return clock && `${day}T${clock}`;
}

/** "25 Dec 2026" or "25 Dec 2026, 09:00"; nothing while the field is empty. */
export function dateWords(value: string): string {
	const found = VALUE.exec(value);
	if (!found) {
		return "";
	}
	const [, year, month, day, clock] = found;
	const name = MONTHS[Number(month) - 1]?.slice(0, 3) ?? "";
	const words = `${Number(day)} ${name.charAt(0).toUpperCase()}${name.slice(1)} ${year}`;
	return clock ? `${words}, ${clock}` : words;
}

/** The day of a value as the calendar takes it, on the device's own clock. */
export function calendarDay(value: string): Date | undefined {
	const found = VALUE.exec(value);
	return found
		? new Date(Number(found[1]), Number(found[2]) - 1, Number(found[3]))
		: undefined;
}

/** A day of the calendar as "2026-12-25". */
export function dayOfCalendar(day: Date): string {
	return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
}
