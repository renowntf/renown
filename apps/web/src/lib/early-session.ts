// The session check of a merc who was signed in here last, asked for as the
// page begins to load instead of after all of its code is in: on a phone
// that is seconds later. The script in <head> (layout.tsx) asks the API for
// what the page's code will ask first, and the auth client takes that answer
// instead of asking again (auth-client.ts).
//
// Only a marked merc's page asks early (merc-mark.ts): a guest's has nothing
// to wait for. An answer is used once. One that failed counts as a try that
// failed, so the client asks again by itself, and one that has lain too long,
// or that a sign-in or sign-out has made old, is left.

import { MERC_MARK } from "./merc-mark";

const ASKED = "rnEarlySession";
/** Older than this, the page asks for itself. */
export const EARLY_KEEPS_MS = 20_000;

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

/** The auth API's addresses under the server's own. */
function addresses(serverUrl: string) {
	const at = (path: string) => new URL(`/api/auth/${path}`, serverUrl).href;
	return { accounts: at("list-accounts"), session: at("get-session") };
}

/** Asks for the session, and on the account page for its ways to sign in. */
export function earlySessionScript(serverUrl: string): string {
	const { accounts, session } = addresses(serverUrl);
	return [
		`try{if(document.documentElement.hasAttribute(${JSON.stringify(MERC_MARK)})){`,
		`var a={},u=[${JSON.stringify(session)}];`,
		`if(location.pathname==="/account")u.push(${JSON.stringify(accounts)});`,
		'u.forEach(function(x){a[x]=fetch(x,{credentials:"include"});a[x].catch(function(){})});',
		`window.${ASKED}={answers:a,at:Date.now()}`,
		"}}catch(e){}",
	].join("");
}

/** A fetch that gives the early answer to the first who asks for it. */
export function withEarlySession(
	fetch: Fetch,
	page: EarlyWindow | undefined = typeof window === "undefined"
		? undefined
		: (window as unknown as EarlyWindow)
): Fetch {
	return (input, init) => {
		const early = page?.[ASKED];
		if (!(page && early)) {
			return fetch(input, init);
		}
		const isRead = (init?.method ?? "GET").toUpperCase() === "GET";
		if (!isRead || Date.now() - early.at > EARLY_KEEPS_MS) {
			page[ASKED] = undefined;
			return fetch(input, init);
		}
		const address = String(input);
		const answer = early.answers[address];
		early.answers[address] = undefined;
		return answer ?? fetch(input, init);
	};
}
