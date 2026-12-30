// An authenticator app for the checks that sign in as staff: it reads the key
// the site shows for typing in by hand, and gives the codes of that key.

import { sleep } from "bun";

import { totpCode, totpStep } from "../packages/auth/src/lib/second-step-totp";

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const LOOK_MS = 500;

/** The app's secret, from the key the page shows for typing in by hand. */
export function secretOf(key: string): string {
	let bits = "";
	for (const letter of key.replaceAll(" ", "")) {
		const at = BASE32.indexOf(letter);
		bits += at < 0 ? "" : at.toString(2).padStart(5, "0");
	}
	const bytes = bits.match(/.{8}/g) ?? [];
	return Buffer.from(bytes.map((byte) => Number.parseInt(byte, 2))).toString();
}

/** Gives a new code each time. A code counts once, so after the first one
 * this waits for the app's next 30 seconds, as a person does. */
export function authenticator(key: string): () => Promise<string> {
	const secret = secretOf(key);
	let used = 0;
	return async () => {
		while (totpStep(Date.now()) <= used) {
			// biome-ignore lint/performance/noAwaitInLoops: waits for the next code.
			await sleep(LOOK_MS);
		}
		used = totpStep(Date.now());
		return totpCode(secret, used);
	};
}
