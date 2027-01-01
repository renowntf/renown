// What became of a change whose answer never came back. The change may have
// reached Renown all the same, so the page looks at what is there now before
// it tells a person that nothing happened.

/** Renown answered, and the answer was no. Its message is for the person. */
export class RefusedCall extends Error {
	readonly code: string | null;
	readonly status: number;

	constructor(message: string, status: number, code: string | null = null) {
		super(message);
		this.name = "RefusedCall";
		this.code = code;
		this.status = status;
	}
}

/** True when nobody can tell from the error whether the change was made. */
export function isLost(error: unknown): boolean {
	return !(error instanceof RefusedCall) || error.status >= 500;
}

/** Signed out: another session took this one's place, or it was ended. */
export function isSignedOut(error: unknown): boolean {
	return error instanceof RefusedCall && error.status === 401;
}

/**
 * Makes a change and reads again, also when the change failed: another tab or
 * a lost answer may have left the page behind. A failed change that is there
 * all the same counts as made.
 */
export async function changeAndRead<T>({
	change,
	isDone,
	read,
}: {
	change: () => Promise<unknown>;
	isDone: (now: T) => boolean;
	read: () => Promise<T | undefined>;
}): Promise<void> {
	try {
		await change();
	} catch (error) {
		const now = await read();
		if (now !== undefined && isDone(now)) {
			return;
		}
		throw error;
	}
	await read();
}

/** Kept over the tries of one change that works only once. */
export interface FirstCodeMemory {
	isLost: boolean;
}

/**
 * Sends the first code of a new authenticator. Once an answer got lost, the
 * app may be on already and refuse every later code, so then it asks. Without
 * a lost answer a refusal stands: an app that is on was set up somewhere else
 * and has other recovery codes.
 */
export async function sendFirstCode({
	isOn,
	memory,
	send,
}: {
	isOn: () => Promise<boolean>;
	memory: FirstCodeMemory;
	send: () => Promise<unknown>;
}): Promise<void> {
	try {
		await send();
	} catch (error) {
		memory.isLost ||= isLost(error);
		if (memory.isLost && (await isOn())) {
			return;
		}
		throw error;
	}
}

const LINK_USED = "INVALID_TOKEN";

/**
 * Saves a new password with the link of a mail. The link works once: when it
 * is refused after a lost answer, the password may be saved all the same.
 */
export async function sendNewPassword(
	send: () => Promise<unknown>,
	memory: FirstCodeMemory
): Promise<void> {
	try {
		await send();
	} catch (error) {
		if (error instanceof RefusedCall && error.code === LINK_USED) {
			throw new Error(
				memory.isLost
					? "Your new password may be saved already. Go back to sign in and try it. If it does not work, ask for a new link."
					: "That link is too old or was used already. Ask for a new one."
			);
		}
		memory.isLost ||= isLost(error);
		throw error;
	}
}

const COOKIE_GONE = "INVALID_TWO_FACTOR_COOKIE";

/**
 * Sends the code of a sign-in. It works once: a lost answer may have signed
 * the browser in, and another tab may have as well.
 */
export async function sendSignInCode(
	send: () => Promise<unknown>,
	isSignedIn: () => Promise<boolean>
): Promise<void> {
	try {
		await send();
	} catch (error) {
		const isPlainNo = error instanceof RefusedCall && error.status < 500;
		const isGone = isPlainNo && error.code === COOKIE_GONE;
		const mayBeIn = !isPlainNo || isGone || error.status === 409;
		if (mayBeIn && (await isSignedIn())) {
			return;
		}
		throw isGone
			? new Error("This sign-in has ended. Press Back and sign in again.")
			: error;
	}
}
