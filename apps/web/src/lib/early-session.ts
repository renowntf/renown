// The session check and the portal's data of a merc who was signed in here
// last, asked for as the page begins to load instead of after all of its code
// is in: on a phone that is seconds later. The script in <head> (layout.tsx)
// asks the API for what the page's code will ask first, and the auth client
// (auth-client.ts) and the portal (use-portal-data.ts) take those answers
// instead of asking again.
//
// Only a marked merc's page asks early (merc-mark.ts): a guest's has nothing
// to wait for. An answer is used once. One that failed counts as a try that
// failed, so whoever takes it asks again, and one that has lain too long,
// or that a sign-in or sign-out has made old, is left.

import { MERC_MARK } from "./merc-mark";

const ASKED = "rnEarlySession";
/** Older than this, the page asks for itself. */
export const EARLY_KEEPS_MS = 20_000;
/** What every portal screen shows (server: routes/portal.ts). */
export const PORTAL_PATH = "/api/renown/portal";
/** The pages that draw the portal (app/, RenownPortal). */
export const PORTAL_PAGES =
	/^\/((contracts|event|items|live|loadout|mann-co|pass|play|records)(\/.*)?)?$/;

type Fetch = (
	input: string | URL | Request,
	init?: RequestInit
) => Promise<Response>;

interface EarlyWindow {
	[ASKED]?: {
		answers: Partial<Record<string, Promise<Response>>>;
		at: number;
	};
}

/** The API's addresses under the server's own. */
function addresses(serverUrl: string) {
	const at = (path: string) => new URL(`/api/auth/${path}`, serverUrl).href;
	return {
		accounts: at("list-accounts"),
		portal: new URL(PORTAL_PATH, serverUrl).href,
		session: at("get-session"),
	};
}

/**
 * Asks for the session, on a portal page for the portal's data, and on the
 * account page for its ways to sign in.
 */
export function earlySessionScript(serverUrl: string): string {
	const { accounts, portal, session } = addresses(serverUrl);
	return [
		`try{if(document.documentElement.hasAttribute(${JSON.stringify(MERC_MARK)})){`,
		`var a={},u=[${JSON.stringify(session)}];`,
		`if(location.pathname==="/account")u.push(${JSON.stringify(accounts)});`,
		`if(${PORTAL_PAGES}.test(location.pathname))u.push(${JSON.stringify(portal)});`,
		'u.forEach(function(x){a[x]=fetch(x,{cache:"no-store",credentials:"include"});a[x].catch(function(){})});',
		`window.${ASKED}={answers:a,at:Date.now()}`,
		"}}catch(e){}",
	].join("");
}

const thisPage = () =>
	typeof window === "undefined"
		? undefined
		: (window as unknown as EarlyWindow);

/** The early answer of an address, for the first who asks for it. */
export function takeEarly(
	address: string,
	page: EarlyWindow | undefined = thisPage()
): Promise<Response> | undefined {
	const early = page?.[ASKED];
	if (!(page && early)) {
		return;
	}
	if (Date.now() - early.at > EARLY_KEEPS_MS) {
		page[ASKED] = undefined;
		return;
	}
	const answer = early.answers[address];
	early.answers[address] = undefined;
	return answer;
}

/** A fetch that gives the early answer to the first who asks for it. */
export function withEarlySession(
	fetch: Fetch,
	page: EarlyWindow | undefined = thisPage()
): Fetch {
	return (input, init) => {
		if ((init?.method ?? "GET").toUpperCase() !== "GET") {
			if (page) {
				page[ASKED] = undefined;
			}
			return fetch(input, init);
		}
		return takeEarly(String(input), page) ?? fetch(input, init);
	};
}
