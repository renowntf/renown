// The Account page's reading of the API: which ways an account can sign in,
// and the plain words for how connecting Steam went. One account can hold an
// email with a password and one Steam account; both lead to the same records.

/** One sign-in row of an account, as the auth API lists it. */
export interface SignInRow {
	accountId: string;
	providerId: string;
}

export interface SignInMethods {
	/** Whether the account has an email and password. */
	email: boolean;
	/** The connected Steam ID, or null. */
	steamId: string | null;
}

/** The ways this account can sign in. */
export function signInMethods(rows: readonly SignInRow[]): SignInMethods {
	return {
		email: rows.some((row) => row.providerId === "credential"),
		steamId: rows.find((row) => row.providerId === "steam")?.accountId ?? null,
	};
}

const STAND_IN_EMAIL = /^steam-\d+@renown\.tf$/i;

/**
 * True for the made-up address of a Steam-only account (the auth package
 * makes it, lib/steam-user.ts). It is no mailbox, so no screen shows it.
 */
export function isStandInEmail(email: string): boolean {
	return STAND_IN_EMAIL.test(email.trim());
}

export interface SteamOutcomeNote {
	good: boolean;
	/** The way on is a report, the one way to staff without signing in. */
	report?: true;
	text: string;
}

const STEAM_OUTCOMES: Readonly<Record<string, SteamOutcomeNote>> = {
	already: {
		good: true,
		text: "This Steam account was already connected.",
	},
	banned: {
		good: false,
		report: true,
		text: "This Steam account is banned from Renown, so it cannot sign in. If you think the ban is wrong, send a report.",
	},
	confirm: {
		good: false,
		text: "Nothing was changed. This account has two-step sign-in, so confirm it's you first: press Connect Steam.",
	},
	connected: {
		good: true,
		text: "Steam is connected. You can sign in with Steam or with your email, and both lead to this account.",
	},
	expired: {
		good: false,
		text: "Steam took too long or was opened twice, so nothing was changed. Press the Steam button to try again.",
	},
	failed: {
		good: false,
		text: "Steam did not confirm the sign-in. Sign in with Steam again.",
	},
	joined: {
		good: true,
		text: "Your Steam account and your email account are now one account. Rank, items and records stayed with it. If this browser showed notifications, turn them on again below.",
	},
	"other-steam": {
		good: false,
		text: "This account already has a different Steam account. One Renown account holds one Steam account.",
	},
	signin: {
		good: false,
		text: "Nothing was changed: sign in first, then connect Steam again.",
	},
	taken: {
		good: false,
		text: "That Steam account belongs to another Renown account that has its own email. Sign in to that account instead.",
	},
	unreachable: {
		good: false,
		text: "Steam did not answer in time. Sign in with Steam again in a moment.",
	},
};

/**
 * The words for `?steam=<outcome>`, the answer the API sends the visitor back
 * with after connecting Steam. Null for anything else in the address.
 */
export function steamOutcomeNote(value: unknown): SteamOutcomeNote | null {
	if (typeof value !== "string" || !Object.hasOwn(STEAM_OUTCOMES, value)) {
		return null;
	}
	return STEAM_OUTCOMES[value] ?? null;
}

/**
 * The words for `?confirmed=1`, where the link of a confirm mail leads. The
 * API adds `error` when the link was no good.
 */
export function confirmedNote(
	confirmed: string | null,
	error: string | null
): SteamOutcomeNote | null {
	if (confirmed !== "1") {
		return null;
	}
	return error
		? {
				good: false,
				text: "That link does not work any more. Get a new one on your account page, under Monthly report by email.",
			}
		: { good: true, text: "Your email is confirmed." };
}

/** What the API says after an email was added to a Steam account. */
export function addEmailDoneLine(joined: boolean): string {
	return joined
		? "Your two accounts are now one. Sign in with Steam or with that email."
		: "Email added. You can sign in with Steam or with your email now.";
}
