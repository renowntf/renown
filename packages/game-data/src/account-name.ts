import { CHAT_NAME_MAX, chatLength, cleanPlayerName } from "./chat";

// The name a new account with an email picks. The sign-up form and the API
// keep the same rule; an account with Steam carries its Steam name instead.

export const ACCOUNT_NAME_MIN = 2;
/** As long as Steam lets a name be. */
export const ACCOUNT_NAME_MAX = CHAT_NAME_MAX;

/** Why this name cannot be taken, or null when it can. */
export function accountNameProblem(raw: string): string | null {
	const length = chatLength(cleanPlayerName(raw));
	if (length < ACCOUNT_NAME_MIN) {
		return `A name has at least ${ACCOUNT_NAME_MIN} characters`;
	}
	return length > ACCOUNT_NAME_MAX
		? `A name has at most ${ACCOUNT_NAME_MAX} characters`
		: null;
}
