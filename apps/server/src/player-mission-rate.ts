import { createRateWindow } from "./chat/chat-rate";

// How often the Mission workshop saves and hands out files. The editor saves
// about two seconds after a change, so a busy maker stays far below these.

const MINUTE = 60_000;

/** Saves, shares and deletes per account. */
export const missionSaveRate = createRateWindow([
	{ lines: 60, windowMs: MINUTE },
	{ lines: 900, windowMs: 60 * MINUTE },
]);
/** The same per network address, whoever is signed in. */
export const missionAddressRate = createRateWindow([
	{ lines: 180, windowMs: MINUTE },
]);
/** Popfile downloads per network address. */
export const missionDownloadRate = createRateWindow([
	{ lines: 60, windowMs: MINUTE },
]);
/** Starts of a mission on a Renown server, per account. */
export const missionStartRate = createRateWindow([
	{ lines: 6, windowMs: MINUTE },
	{ lines: 40, windowMs: 60 * MINUTE },
]);

/** Forgets every count (tests). */
export function forgetPlayerMissionRates(): void {
	missionSaveRate.forget();
	missionAddressRate.forget();
	missionDownloadRate.forget();
	missionStartRate.forget();
}
