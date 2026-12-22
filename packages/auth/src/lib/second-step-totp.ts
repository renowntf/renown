// The six digits an authenticator app shows, worked out here only to learn
// which 30 seconds a code belongs to, so one code counts once. Better Auth
// makes the secret and does the check at sign-in.

import { createHmac, timingSafeEqual } from "node:crypto";

const STEP_MS = 30_000;
const DIGITS = 6;
/** A code from the step before or after still counts, for a clock that is off. */
const WINDOW = 1;

/** The code of one 30-second step. The key is the secret's own bytes. */
export function totpCode(secret: string, step: number): string {
	const counter = Buffer.alloc(8);
	counter.writeBigUInt64BE(BigInt(step));
	const mac = createHmac("sha1", Buffer.from(secret, "utf8"))
		.update(counter)
		.digest();
	const offset = (mac.at(-1) ?? 0) % 16;
	const number = mac.readUInt32BE(offset) % 2 ** 31;
	return String(number % 10 ** DIGITS).padStart(DIGITS, "0");
}

export function totpStep(now: number): number {
	return Math.floor(now / STEP_MS);
}

/** The step a code belongs to, or null when it is wrong. */
export function matchingStep(
	secret: string,
	code: string,
	now: number
): number | null {
	const given = Buffer.from(code, "utf8");
	const current = totpStep(now);
	let match: number | null = null;
	for (let step = current - WINDOW; step <= current + WINDOW; step += 1) {
		const wanted = Buffer.from(totpCode(secret, step), "utf8");
		if (given.length === wanted.length && timingSafeEqual(given, wanted)) {
			match = step;
		}
	}
	return match;
}
