import { describe, expect, test } from "bun:test";

import {
	EARLY_KEEPS_MS,
	earlySessionScript,
	withEarlySession,
} from "./early-session";
import { MERC_MARK } from "./merc-mark";
import { patientFetch } from "./patient-fetch";

const SERVER = "https://api.example.test";
const SESSION = `${SERVER}/api/auth/get-session`;
const ACCOUNTS = `${SERVER}/api/auth/list-accounts`;

type Page = NonNullable<Parameters<typeof withEarlySession>[1]>;

/** The script as the page runs it, and what it asked the API for. */
function load(
	pathname = "/",
	{
		answer = () => Promise.resolve(Response.json("early")),
		marked = true,
	}: { answer?: () => Promise<Response>; marked?: boolean } = {}
) {
	const asked: { credentials?: string; url: string }[] = [];
	const page: Page = {};
	const document = {
		documentElement: {
			hasAttribute: (name: string) => marked && name === MERC_MARK,
		},
	};
	const fetch = (url: string, init: RequestInit) => {
		asked.push({ credentials: init.credentials, url });
		return answer();
	};
	new Function(
		"window",
		"document",
		"location",
		"fetch",
		earlySessionScript(SERVER)
	)(page, document, { pathname }, fetch);
	return { asked, page };
}

/** The page's own fetch: what went on to the API. */
function own() {
	const urls: string[] = [];
	const fetch = (input: string | URL | Request) => {
		urls.push(String(input));
		return Promise.resolve(Response.json("own"));
	};
	return { fetch, urls };
}

describe("earlySessionScript", () => {
	test("a merc's page asks for the session with the sign-in cookie", () => {
		expect(load().asked).toEqual([{ credentials: "include", url: SESSION }]);
	});

	test("the account page asks for the ways to sign in as well", () => {
		expect(load("/account").asked.map(({ url }) => url)).toEqual([
			SESSION,
			ACCOUNTS,
		]);
		expect(load("/account/security").asked).toHaveLength(1);
	});

	test("a guest's page asks for nothing", () => {
		const { asked, page } = load("/account", { marked: false });
		expect(asked).toEqual([]);
		expect(page).toEqual({});
	});
});

describe("withEarlySession", () => {
	test("the first ask gets the early answer, the next one a new answer", async () => {
		const { fetch, urls } = own();
		const ask = withEarlySession(fetch, load("/account").page);
		// The auth client asks with a URL, not with text.
		expect(await (await ask(new URL(SESSION))).json()).toBe("early");
		expect(await (await ask(ACCOUNTS)).json()).toBe("early");
		expect(urls).toEqual([]);
		expect(await (await ask(SESSION)).json()).toBe("own");
		expect(urls).toEqual([SESSION]);
	});

	test("another address is asked as always and the early answer waits", async () => {
		const { fetch, urls } = own();
		const ask = withEarlySession(fetch, load().page);
		await ask(`${SESSION}?disableCookieCache=true`);
		expect(urls).toHaveLength(1);
		expect(await (await ask(SESSION)).json()).toBe("early");
	});

	test("a sign-in or sign-out leaves the early answer behind", async () => {
		const { fetch, urls } = own();
		const ask = withEarlySession(fetch, load().page);
		await ask(`${SERVER}/api/auth/sign-out`, { method: "POST" });
		expect(await (await ask(SESSION)).json()).toBe("own");
		expect(urls).toHaveLength(2);
	});

	test("an answer that has lain too long is not used", async () => {
		const { fetch } = own();
		const { page } = load();
		const realNow = Date.now;
		const later = realNow() + EARLY_KEEPS_MS + 1;
		Date.now = () => later;
		try {
			const ask = withEarlySession(fetch, page);
			expect(await (await ask(SESSION)).json()).toBe("own");
		} finally {
			Date.now = realNow;
		}
	});

	test("an early ask that failed is asked again by the auth client's fetch", async () => {
		const { fetch, urls } = own();
		const { page } = load("/", {
			answer: () => Promise.reject(new TypeError("Failed to fetch")),
		});
		const ask = patientFetch({
			fetch: withEarlySession(fetch, page),
			retryDelaysMs: [1, 1],
		});
		expect(await (await ask(SESSION)).json()).toBe("own");
		expect(urls).toEqual([SESSION]);
	});

	test("without a page, as on the server, it is the plain fetch", async () => {
		const { fetch, urls } = own();
		await withEarlySession(fetch, undefined)(SESSION);
		expect(urls).toEqual([SESSION]);
	});
});
