// The time zone an account may choose for the site. Times are stored in UTC;
// the zone only says how the site shows them (apps/web lib/time-zone.ts).

/** Longer than any IANA name ("America/Argentina/ComodRivadavia" is 32). */
const ZONE_MAX = 64;

/** An IANA zone this runtime can show times in: "Asia/Singapore", "UTC". */
export function isTimeZone(value: unknown): value is string {
	if (typeof value !== "string" || !value || value.length > ZONE_MAX) {
		return false;
	}
	try {
		new Intl.DateTimeFormat("en", { timeZone: value }).format(0);
		return true;
	} catch {
		return false;
	}
}
