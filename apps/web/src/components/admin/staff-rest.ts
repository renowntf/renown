// The shield in the top bar is drawn again on every page (shell/staff-door.tsx).
// Once the API refused its read, for want of a second step or of the role,
// asking on the next page only gets the same answer. So a refusal gives the
// shield a rest, for the whole tab, until the admin pages do open
// (admin-desk.tsx) or the rest is over.

/** How long the shield asks nothing after a refusal. */
export const STAFF_REST_MS = 10 * 60_000;

/** On the page's own clock, which a wrong computer clock does not move. */
let restsUntil: number | null = null;

/** Whether the shield leaves its question for later. */
export function staffRests(now = performance.now()): boolean {
	return restsUntil !== null && now < restsUntil;
}

/** The API refused a staff read. */
export function restStaff(now = performance.now()) {
	restsUntil = now + STAFF_REST_MS;
}

/** The API answered a staff read. True when that ended a rest. */
export function wakeStaff(): boolean {
	const rested = restsUntil !== null;
	restsUntil = null;
	return rested;
}
