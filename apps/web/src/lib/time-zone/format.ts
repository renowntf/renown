// Times in words, in the zone the reader wants (store.ts), and the two ways
// between a stored UTC time and a date field.

const formats = new Map<string, Intl.DateTimeFormat>();

/** One formatter per locale, zone and shape: making them is slow. */
function formatOf(
	options: Intl.DateTimeFormatOptions,
	zone: string,
	locale: string | undefined
): Intl.DateTimeFormat {
	const key = `${locale ?? ""}|${zone}|${JSON.stringify(options)}`;
	const kept = formats.get(key);
	if (kept) {
		return kept;
	}
	const made = new Intl.DateTimeFormat(locale, { ...options, timeZone: zone });
	formats.set(key, made);
	return made;
}

/** A time in a zone; nothing for one that is not a time. Without a locale the
 * reader's own is used. */
export function zoneWords(
	at: Date | number | string,
	options: Intl.DateTimeFormatOptions,
	zone: string,
	locale?: string
): string {
	const time = new Date(at);
	return Number.isNaN(time.getTime())
		? ""
		: formatOf(options, zone, locale).format(time);
}

const DAY: Intl.DateTimeFormatOptions = {
	day: "numeric",
	month: "short",
	year: "numeric",
};

/** "12 Nov 2026". */
export function zoneDay(at: Date | number | string, zone: string): string {
	return zoneWords(at, DAY, zone, "en-GB");
}

const CLOCK: Intl.DateTimeFormatOptions = {
	hour: "2-digit",
	minute: "2-digit",
};

/** "14:02", as the reader writes it. */
export function zoneTime(at: Date | number | string, zone: string): string {
	return zoneWords(at, CLOCK, zone);
}

/** "14:02" today, "27 Nov 14:02" on another day, as the reader writes it. */
export function zoneClock(
	at: Date | number | string,
	now: number,
	zone: string
): string {
	const time = zoneTime(at, zone);
	if (time === "" || zoneDay(at, zone) === zoneDay(now, zone)) {
		return time;
	}
	return `${zoneWords(at, { day: "numeric", month: "short" }, zone)} ${time}`;
}

/** A zone's name for people: "America/New York". */
export function zoneName(zone: string): string {
	return zone.replaceAll("_", " ");
}

const FIELD: Intl.DateTimeFormatOptions = {
	day: "2-digit",
	hour: "2-digit",
	hourCycle: "h23",
	minute: "2-digit",
	month: "2-digit",
	year: "numeric",
};

/** A stored time as a datetime-local field takes it: "2026-12-25T09:00". */
export function toZoneInput(at: number | string, zone: string): string {
	const time = new Date(at);
	if (Number.isNaN(time.getTime())) {
		return "";
	}
	const parts: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};
	for (const part of formatOf(FIELD, zone, "en-GB").formatToParts(time)) {
		parts[part.type] = part.value;
	}
	return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** How far a zone's clock is ahead of UTC at a time, in ms. */
function aheadAt(time: number, zone: string): number {
	const minute = Math.floor(time / 60_000) * 60_000;
	return Date.parse(`${toZoneInput(minute, zone)}Z`) - minute;
}

/** What a datetime-local field holds, as the UTC time to store; null while
 * the field is empty. An hour the clocks skip lands right next to the skip. */
export function fromZoneInput(value: string, zone: string): string | null {
	const wall = Date.parse(`${value}Z`);
	if (Number.isNaN(wall)) {
		return null;
	}
	const guess = wall - aheadAt(wall, zone);
	// The guess read the clock at the wrong moment near a change of clocks.
	const time = wall - aheadAt(guess, zone);
	return new Date(time).toISOString();
}
