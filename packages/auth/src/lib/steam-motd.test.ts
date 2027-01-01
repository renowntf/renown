import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { sleep } from "bun";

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
const { secondStepPlugins } = await import("./second-step");
const { hashMotdTicket, steamMotdEndpoints } = await import("./steam-motd");

// The MOTD sign-in, end to end through Better Auth: a ticket minted the way
// the API mints it for a game server (apps/server routes/game-server.ts),
// spent by the page's exchange, and refused once used or too old.

const STEAM_ID = "76561190000001214";
const database: Record<string, Record<string, unknown>[]> = {
	account: [],
	passkey: [],
	session: [],
	twoFactor: [],
	user: [],
	verification: [],
};
// The ticket collection: by hash, with its expiry, like renown_motd_tickets.
const tickets = new Map<string, Record<string, unknown>>();
const auth = betterAuth({
	baseURL: "http://renown.test",
	database: memoryAdapter(database),
	plugins: [
		admin(),
		...secondStepPlugins("http://web.test"),
		{
			endpoints: steamMotdEndpoints(async (ticket) => {
				const hash = hashMotdTicket(ticket);
				const record = tickets.get(hash);
				tickets.delete(hash);
				return record && (record.expiresAt as Date) > new Date()
					? record
					: null;
			}),
			id: "steam-motd-test",
		},
	],
	secret: "renown-test-secret-012345678901234567890123",
});
const originalFetch = globalThis.fetch;

beforeEach(() => {
	// Steam's profile reads fail: the account gets its fallback name.
	globalThis.fetch = Object.assign(
		async () => new Response("unavailable", { status: 404 }),
		{ preconnect: originalFetch.preconnect }
	);
});

afterEach(() => {
	globalThis.fetch = originalFetch;
	tickets.clear();
	for (const rows of Object.values(database)) {
		rows.length = 0;
	}
});

/** A ticket as the game server route makes it: random, kept as a WebCrypto SHA-256. */
async function mintTicket(
	fields: Record<string, unknown> = {},
	lifetimeMs = 60_000
): Promise<string> {
	const ticket = `${crypto.randomUUID()}${crypto.randomUUID()}`;
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(ticket)
	);
	const hash = Array.from(new Uint8Array(digest), (byte) =>
		byte.toString(16).padStart(2, "0")
	).join("");
	tickets.set(hash, {
		expiresAt: new Date(Date.now() + lifetimeMs),
		purpose: "portal",
		serverId: "missions-chicago",
		steamId: STEAM_ID,
		...fields,
	});
	return ticket;
}

function exchange(ticket: string) {
	return auth.handler(
		new Request("http://renown.test/api/auth/steam/motd/exchange", {
			body: JSON.stringify({ ticket }),
			headers: {
				"content-type": "application/json",
				origin: "http://renown.test",
			},
			method: "POST",
		})
	);
}

function sessionCookieOf(response: Response): string | undefined {
	return response.headers
		.get("set-cookie")
		?.match(/(?:__Secure-)?better-auth\.session_token=[^;]+/)?.[0];
}

async function sessionUser(cookie: string | undefined) {
	const response = await auth.handler(
		new Request("http://renown.test/api/auth/get-session", {
			headers: { cookie: cookie ?? "" },
		})
	);
	return ((await response.json()) as { user?: { name: string } } | null)?.user;
}

test("the MOTD page keeps the ticket to itself", async () => {
	const response = await auth.handler(
		new Request("http://renown.test/api/auth/steam/motd")
	);
	const html = await response.text();
	expect(response.status).toBe(200);
	expect(response.headers.get("content-type")).toContain("text/html");
	expect(response.headers.get("referrer-policy")).toBe("no-referrer");
	expect(response.headers.get("cache-control")).toBe("no-store");
	const csp = response.headers.get("content-security-policy") ?? "";
	expect(csp).toContain("default-src 'none'");
	expect(csp).toContain("connect-src 'self'");
	expect(csp).toMatch(/script-src 'sha256-[A-Za-z0-9+/=]+'/);
	// It reads the fragment, clears the address bar, then exchanges it.
	expect(html).toContain('<meta name="referrer" content="no-referrer">');
	expect(html.indexOf("history.replaceState")).toBeLessThan(
		html.indexOf("fetch(")
	);
	expect(html).toContain('"/exchange"');
	expect(html).toContain('"http://web.test/?ingame=1"');
});

test("a fresh ticket signs a new merc in once, as its own Steam account", async () => {
	const ticket = await mintTicket();
	const response = await exchange(ticket);
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({
		url: "http://web.test/?steam=connected&ingame=1",
	});
	expect(response.headers.get("referrer-policy")).toBe("no-referrer");
	expect(response.headers.get("cache-control")).toBe("no-store");
	const cookie = sessionCookieOf(response);
	expect(cookie).toBeTruthy();
	expect(database.user).toHaveLength(1);
	expect(database.user[0]?.email).toBe(`steam-${STEAM_ID}@renown.tf`);
	expect(database.session[0]?.inGame).toBe(true);
	expect(await sessionUser(cookie)).toMatchObject({ name: "Steam 001214" });

	// The same ticket again signs nobody in.
	const again = await exchange(ticket);
	expect(again.status).toBe(401);
	expect(sessionCookieOf(again)).toBeUndefined();
	expect(database.session).toHaveLength(1);
});

/** Steam's public profile page of the test merc, with this name. */
function steamProfile(name: string): Response {
	return new Response(
		`<profile><steamID64>${STEAM_ID}</steamID64><steamID><![CDATA[${name}]]></steamID></profile>`
	);
}

/** Steam that answers only when the test says so. */
function slowSteam() {
	const answer = Promise.withResolvers<Response>();
	globalThis.fetch = Object.assign(() => answer.promise, {
		preconnect: originalFetch.preconnect,
	});
	return answer;
}

test("a merc with an account signs in without waiting for Steam", async () => {
	await exchange(await mintTicket());
	const steam = slowSteam();
	const response = await exchange(await mintTicket());
	expect(response.status).toBe(200);
	expect(sessionCookieOf(response)).toBeTruthy();
	expect(database.user[0]?.name).toBe("Steam 001214");

	// Steam's answer comes later and still reaches the account.
	steam.resolve(steamProfile("Example Scout"));
	await sleep(20);
	expect(database.user[0]?.name).toBe("Example Scout");
	expect(database.user).toHaveLength(1);
});

test("a profile that cannot be saved after the sign-in breaks nothing", async () => {
	await exchange(await mintTicket());
	const steam = slowSteam();
	const response = await exchange(await mintTicket());
	expect(response.status).toBe(200);
	// The account is gone by the time Steam answers.
	database.user.length = 0;
	steam.resolve(steamProfile("Example Scout"));
	await sleep(20);
	expect(database.user).toHaveLength(0);
});

test("a new account waits for the name Steam gives", async () => {
	const steam = slowSteam();
	const signIn = exchange(await mintTicket());
	await sleep(20);
	expect(database.session).toHaveLength(0);
	steam.resolve(steamProfile("Example Medic"));
	expect((await signIn).status).toBe(200);
	expect(database.user[0]?.name).toBe("Example Medic");
});

test("an expired ticket is refused", async () => {
	const ticket = await mintTicket({}, -1000);
	const response = await exchange(ticket);
	expect(response.status).toBe(401);
	expect(sessionCookieOf(response)).toBeUndefined();
	expect(database.user).toHaveLength(0);
});

test("an unknown or malformed ticket is refused", async () => {
	expect(
		(await exchange(`${crypto.randomUUID()}${crypto.randomUUID()}`)).status
	).toBe(401);
	expect((await exchange("short")).status).toBe(400);
	expect(database.session).toHaveLength(0);
});

test("a ticket lands on the page it was asked for", async () => {
	const records = await exchange(await mintTicket({ purpose: "records" }));
	expect(await records.json()).toEqual({
		url: "http://web.test/records?ingame=1",
	});
	const match = await exchange(
		await mintTicket({ purpose: "match", runId: "srv1-run42" })
	);
	expect(await match.json()).toEqual({
		url: "http://web.test/match?runId=srv1-run42&ingame=1",
	});
});

test("a banned merc lands on the page that says so, signed out", async () => {
	await exchange(await mintTicket());
	Object.assign(database.user[0] ?? {}, { banned: true });
	database.session.length = 0;
	const banned = "http://web.test/account?steam=banned&ingame=1";

	const response = await exchange(await mintTicket());
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({ url: banned });
	expect(sessionCookieOf(response)).toBeUndefined();

	const ticket = await mintTicket();
	const old = await auth.handler(
		new Request(`http://renown.test/api/auth/steam/motd?ticket=${ticket}`)
	);
	expect(old.status).toBe(302);
	expect(old.headers.get("location")).toBe(banned);
	expect(sessionCookieOf(old)).toBeUndefined();
	expect(database.session).toHaveLength(0);
});

test("the old ?ticket= form still signs in once, without a referrer", async () => {
	const ticket = await mintTicket({ purpose: "pick" });
	const url = `http://renown.test/api/auth/steam/motd?ticket=${ticket}`;
	const first = await auth.handler(new Request(url));
	expect(first.status).toBe(302);
	expect(first.headers.get("location")).toBe("http://web.test/pick?ingame=1");
	expect(first.headers.get("referrer-policy")).toBe("no-referrer");
	expect(sessionCookieOf(first)).toBeTruthy();

	// Used: home, signed out, still marked as in game.
	const again = await auth.handler(new Request(url));
	expect(again.status).toBe(302);
	expect(again.headers.get("location")).toBe("http://web.test/?ingame=1");
	expect(sessionCookieOf(again)).toBeUndefined();
});
