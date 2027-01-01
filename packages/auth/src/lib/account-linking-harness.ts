// The Better Auth instance, Steam stand-in and helpers shared by the account
// linking tests (account-linking*.test.ts) and the two-step sign-in tests
// (second-step*.test.ts). Import it before anything else: it mocks the
// database and env modules that the auth code reads on load.

import { afterEach, beforeEach, expect, mock } from "bun:test";

mock.module("@renown/db", () => ({ client: {} }));
mock.module("@renown/env/server", () => ({
	env: {
		BETTER_AUTH_URL: "http://renown.test",
		RENOWN_WEB_URL: "http://web.test",
		STEAM_API_KEY: undefined,
	},
}));

const { betterAuth } = await import("better-auth");
const { memoryAdapter } = await import("better-auth/adapters/memory");
const { admin } = await import("better-auth/plugins");
const { setAccountDataHandler } = await import("./account-join");
const { secondStepPlugins } = await import("./second-step");
const { steamOpenId } = await import("./steam-openid");
const { accountFields, USER_FIELDS } = await import("./user-fields");

export { setAccountDataHandler };

const API = "http://renown.test/api/auth";
export const PASSWORD = "correct horse battery";
export const STEAM_ID = "76561198000000001";
export const OTHER_STEAM_ID = "76561198000000002";

type Row = Record<string, unknown>;
export const database: Record<
	"account" | "passkey" | "session" | "twoFactor" | "user" | "verification",
	Row[]
> = {
	account: [],
	passkey: [],
	session: [],
	twoFactor: [],
	user: [],
	verification: [],
};
const auth = betterAuth({
	baseURL: "http://renown.test",
	database: memoryAdapter(database),
	emailAndPassword: {
		enabled: true,
		// The real hash takes about a second each; these tests make many.
		password: {
			hash: (password) => Promise.resolve(`test-hash:${password}`),
			verify: ({ hash, password }) =>
				Promise.resolve(hash === `test-hash:${password}`),
		},
	},
	plugins: [
		admin(),
		accountFields(),
		steamOpenId(),
		...secondStepPlugins("http://web.test"),
	],
	secret: "renown-test-secret-012345678901234567890123",
	session: { freshAge: 0 },
	trustedOrigins: ["http://web.test"],
	user: { additionalFields: USER_FIELDS },
});
const originalFetch = globalThis.fetch;
export const joins: {
	fromUserId: string;
	intoUserId: string;
	steamId: string;
}[] = [];
export const steamLinks: { steamId: string; userId: string }[] = [];
/** Steam IDs banned on every server. */
export const bannedSteamIds = new Set<string>();

/** What the API does with such a ban (apps/server/src/staff-bans.ts). */
function carryBan(input: { steamId: string; userId: string }): Promise<void> {
	const user = database.user.find((row) => row.id === input.userId);
	if (user && bannedSteamIds.has(input.steamId)) {
		user.banned = true;
		const others = database.session.filter(
			(session) => session.userId !== input.userId
		);
		database.session.splice(0, database.session.length, ...others);
	}
	return Promise.resolve();
}

function installSteamStub() {
	// Steam confirms every answer and has no public profile to read.
	globalThis.fetch = Object.assign(
		(input: Parameters<typeof originalFetch>[0]) => {
			const url = input instanceof Request ? input.url : String(input);
			return Promise.resolve(
				url === "https://steamcommunity.com/openid/login"
					? new Response("is_valid:true", { status: 200 })
					: new Response("unavailable", { status: 404 })
			);
		},
		{ preconnect: originalFetch.preconnect }
	);
	setAccountDataHandler({
		carryBan,
		join: (input) => {
			joins.push(input);
			return Promise.resolve();
		},
		steamLinked: (input) => {
			steamLinks.push(input);
			return Promise.resolve();
		},
	});
}

function resetAll() {
	globalThis.fetch = originalFetch;
	setAccountDataHandler(null);
	joins.length = 0;
	steamLinks.length = 0;
	bannedSteamIds.clear();
	for (const rows of Object.values(database)) {
		rows.length = 0;
	}
}

/** Stubs Steam before each test and empties every table after it. */
export function installAccountLinkingHarness() {
	beforeEach(installSteamStub);
	afterEach(resetAll);
}

export function sessionCookieOf(response: Response): string | undefined {
	return response.headers
		.getSetCookie()
		.map((cookie) => cookie.split(";", 1)[0] ?? "")
		.find((cookie) =>
			/^(?:__Secure-)?better-auth\.session_token=.+/.test(cookie)
		);
}

export function post(path: string, body: unknown, cookie?: string) {
	return auth.handler(
		new Request(`${API}${path}`, {
			body: JSON.stringify(body),
			headers: {
				"content-type": "application/json",
				origin: "http://renown.test",
				...(cookie ? { cookie } : {}),
			},
			method: "POST",
		})
	);
}

export function get(path: string, cookie = "") {
	return auth.handler(new Request(`${API}${path}`, { headers: { cookie } }));
}

export async function signUp(email: string) {
	const response = await post("/sign-up/email", {
		email,
		name: "Recruit",
		password: PASSWORD,
	});
	expect(response.status).toBe(200);
	return sessionCookieOf(response) ?? "";
}

export async function signInWithEmail(email: string, password = PASSWORD) {
	const response = await post("/sign-in/email", { email, password });
	return { cookie: sessionCookieOf(response), status: response.status };
}

export async function userIdOf(
	cookie: string | undefined
): Promise<string | null> {
	const response = await auth.handler(
		new Request(`${API}/get-session`, { headers: { cookie: cookie ?? "" } })
	);
	const session = (await response.json()) as { user?: { id?: string } } | null;
	return session?.user?.id ?? null;
}

/**
 * One trip to Steam and back. `startCookie` is the session that asks (with
 * `link`), `returnCookie` the session the browser has when Steam answers.
 * `onSteam` runs while the merc is on Steam's page.
 */
export async function steamTrip(
	steamId: string,
	options: {
		link?: boolean;
		onSteam?: () => unknown;
		returnCookie?: string;
		startCookie?: string;
	} = {}
) {
	const start = await auth.handler(
		new Request(`${API}/steam${options.link ? "?link=1" : ""}`, {
			headers: { cookie: options.startCookie ?? "" },
		})
	);
	const location = start.headers.get("location") ?? "";
	if (!location.startsWith("https://steamcommunity.com/")) {
		return { location, sessionCookie: undefined };
	}
	const stateCookie = start.headers.get("set-cookie")?.split(";", 1)[0] ?? "";
	const returnTo = new URL(
		new URL(location).searchParams.get("openid.return_to") ?? ""
	);
	const callback = new URL(returnTo);
	const identity = `https://steamcommunity.com/openid/id/${steamId}`;
	for (const [key, value] of Object.entries({
		"openid.assoc_handle": "assoc",
		"openid.claimed_id": identity,
		"openid.identity": identity,
		"openid.mode": "id_res",
		"openid.ns": "http://specs.openid.net/auth/2.0",
		"openid.op_endpoint": "https://steamcommunity.com/openid/login",
		"openid.response_nonce": "nonce",
		"openid.return_to": returnTo.toString(),
		"openid.sig": "sig",
		"openid.signed":
			"op_endpoint,return_to,response_nonce,assoc_handle,signed,identity,claimed_id",
	})) {
		callback.searchParams.set(key, value);
	}
	await options.onSteam?.();
	const returnCookie = options.returnCookie ?? options.startCookie;
	const answer = await auth.handler(
		new Request(callback.toString(), {
			headers: {
				cookie: [stateCookie, returnCookie].filter(Boolean).join("; "),
			},
		})
	);
	return {
		location: answer.headers.get("location") ?? "",
		sessionCookie: sessionCookieOf(answer),
	};
}

export function providersOf(userId: string | null): string[] {
	return database.account
		.filter((account) => account.userId === userId)
		.map((account) => String(account.providerId))
		.sort();
}
