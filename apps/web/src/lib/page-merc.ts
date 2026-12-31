// Whose page this is. An open page holds much of the merc who is signed in:
// the wallet, the pass, the loadout, the party, a dozen more. When somebody
// else signs in from another tab, the page hears of it with the next session
// check (use-session.ts). It then shows nothing of either merc and loads
// again, so everything on it is asked for as the new one (#967).
//
// Only another merc does this. A sign-out in another tab leaves the page be:
// an order on its way still gets its answer (#642).

/** The first merc this page heard of, or null: nobody yet. */
let merc: string | null = null;
let leaving = false;

const loadPageAgain = () => window.location.reload();

/** True when somebody else is signed in than the merc this page is of. */
export function isOtherMerc(userId: string | null): boolean {
	return userId !== null && merc !== null && userId !== merc;
}

/** Tells the page who is signed in, or null: nobody, or not known yet. */
export function meetMerc(
	userId: string | null,
	loadAgain: () => void = loadPageAgain
): void {
	if (userId === null) {
		return;
	}
	if (!isOtherMerc(userId)) {
		merc = userId;
		leaving = false;
		return;
	}
	// Every part of the page that knows the session says so: once is enough.
	if (!leaving) {
		leaving = true;
		loadAgain();
	}
}

/** The merc signed out on this page, which dropped what it kept of them: the
 * next one to sign in here needs no new page. */
export function forgetPageMerc(): void {
	merc = null;
	leaving = false;
}
